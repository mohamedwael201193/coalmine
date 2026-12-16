#!/usr/bin/env python3
"""Mutation tester for the Coalmine Gno packages (Python 3 stdlib only).

Usage:
  python tools/mutate/mutate.py [--gno PATH] [--jobs N] [--max N] [--seed N]
                                [--timeout S] [--list] [--only IDS] PKG [PKG ...]
  PKG is relative to gno/, e.g. p/sealcore r/coalseal

For every non-test .gno file of the package it generates single-point mutants,
copies the whole gno/ tree (plus gnowork.toml) to a temporary directory per worker so that
imports resolve, applies ONE mutant at a time to that copy, runs `gno test .` in the
package and classifies the outcome:
  killed   the tests fail
  invalid  the mutant does not compile (reported separately, not counted as killed)
  survived the tests still pass
  timeout  the test run exceeded --timeout seconds
The worktree itself is never modified.  Results: tools/mutate/results/<pkg>.json
"""
import argparse, json, os, random, re, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GNO_DIR = os.path.join(ROOT, "gno")
OUT_DIR = os.path.join(ROOT, "tools", "mutate", "results")

OPS = re.compile(r"<<=|>>=|&\^=|<<|>>|<=|>=|==|!=|&&|\|\||<-|<|>")
CMP_FLIP = {"<": "<=", "<=": "<", ">": ">=", ">=": ">", "==": "!=", "!=": "=="}
LOGIC_FLIP = {"&&": "||", "||": "&&"}
ARITH_HINT = re.compile(r"\[|eight|[Ii]ndex|[Ii]dx|[Ll]eaf|[Oo]ff|len\(")
# This gno build reports a package that does not parse/typecheck as
#   <pkg path>:0: runtime error: invalid memory address or nil pointer dereference
# with no "--- FAIL" line (the same "0 build errors, 1 test errors" footer is printed for
# real test failures, so the footer cannot be used).  A real test failure always prints "--- FAIL".
LOADFAIL_RE = re.compile(r":0: runtime error: invalid memory address or nil pointer dereference")


def mask(line):
    """Return line with string/rune literals and comments replaced by spaces (same length)."""
    out, i, n = [], 0, len(line)
    while i < n:
        c = line[i]
        if c == "/" and i + 1 < n and line[i + 1] == "/":
            out.append(" " * (n - i)); break
        if c in "\"'`":
            q, j = c, i + 1
            while j < n and line[j] != q:
                j += 2 if (line[j] == "\\" and q != "`") else 1
            out.append(" " * (min(j + 1, n) - i)); i = min(j + 1, n); continue
        out.append(c); i += 1
    return "".join(out)


def gen_file(path, rel):
    with open(path, encoding="utf-8", newline="") as f:
        text = f.read()
    lines = text.split("\n")
    muts = []
    in_block = False
    for ln, raw in enumerate(lines):
        if in_block:
            if "*/" in raw: in_block = False
            continue
        if raw.strip().startswith("/*") and "*/" not in raw:
            in_block = True; continue
        m = mask(raw)
        if not m.strip():
            continue
        def add(op, col, old, new, newline):
            muts.append({"file": rel, "line": ln + 1, "op": op, "col": col, "old": old, "new": new,
                         "src": raw.strip(), "mutated_line": newline})
        # comparison and logical operators
        for mt in OPS.finditer(m):
            tok = mt.group(0); s, e = mt.span()
            if tok in CMP_FLIP:
                # skip generic/arrow oddities: '<' directly followed by '-' handled by OPS ('<-')
                add("cmp", s, tok, CMP_FLIP[tok], raw[:s] + CMP_FLIP[tok] + raw[e:])
            elif tok in LOGIC_FLIP:
                add("logic", s, tok, LOGIC_FLIP[tok], raw[:s] + LOGIC_FLIP[tok] + raw[e:])
        has_cmp = any(mt.group(0) in CMP_FLIP for mt in OPS.finditer(m))
        # integer literals next to a comparison operator
        if has_cmp:
            for mt in re.finditer(r"(?:(<=|>=|==|!=|<|>)\s*(\d+)\b)|(?:\b(\d+)\s*(<=|>=|==|!=|<|>))", m):
                if mt.group(2) is not None:
                    a, b = mt.start(2), mt.end(2)
                else:
                    a, b = mt.start(3), mt.end(3)
                if a > 0 and m[a - 1] in "0123456789._xX": continue
                if b < len(m) and m[b] in "xX.": continue
                v = int(m[a:b])
                for nv in ([v + 1] + ([v - 1] if v > 0 else [])):
                    add("offbyone", a, str(v), str(nv), raw[:a] + str(nv) + raw[b:])
        # + / - in index or height arithmetic (skip lines with string literals: string concat)
        if ARITH_HINT.search(m) and '"' not in raw and "`" not in raw:
            for mt in re.finditer(r"[+-]", m):
                s = mt.start()
                ch = m[s]
                prev = m[:s].rstrip()
                nxt = m[s + 1:s + 2]
                if not prev or not (prev[-1].isalnum() or prev[-1] in ")]_"): continue
                if nxt in ("+", "-", "=") or (s > 0 and m[s - 1] in "+-"): continue
                if prev.split()[-1:] and prev.split()[-1] in ("return", "case"): continue
                new = "-" if ch == "+" else "+"
                add("arith", s, ch, new, raw[:s] + new + raw[s + 1:])
        # return true / return false
        mt = re.match(r"^(\s*)return (true|false)\s*$", m)
        if mt:
            new = "false" if mt.group(2) == "true" else "true"
            s = m.index("return")
            add("retbool", s, mt.group(2), new, raw[:s] + "return " + new)
        # delete a single-line panic guard
        mt = re.match(r"^(\s*)panic\(.*\)\s*$", m)
        if mt and m.count("(") == m.count(")"):
            add("delpanic", 0, raw.strip(), "", mt.group(1))
    return muts


def list_mutants(pkg):
    pdir = os.path.join(GNO_DIR, pkg)
    muts = []
    for fn in sorted(os.listdir(pdir)):
        if fn.endswith(".gno") and not fn.endswith("_test.gno") and not fn.endswith("_filetest.gno"):
            muts += gen_file(os.path.join(pdir, fn), fn)
    for i, m in enumerate(muts):
        m["id"] = i
    return muts


def apply(path, m):
    with open(path, encoding="utf-8", newline="") as f:
        lines = f.read().split("\n")
    lines[m["line"] - 1] = m["mutated_line"]
    return "\n".join(lines)


def classify(rc, out, timed_out):
    if timed_out: return "timeout"
    if rc == 0: return "survived"
    if out.startswith("INFRASTRUCTURE ERROR"): return "error"
    if "--- FAIL" in out or "panic:" in out: return "killed"
    return "invalid" if LOADFAIL_RE.search(out) else "killed"


def load_equiv():
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "equivalent.json")
    return json.load(open(p)) if os.path.exists(p) else {}


def finish(d, pkg):
    """Mark hand-reviewed equivalent mutants (equivalent.json: {pkg: {id: reason}}) and recount."""
    eq = load_equiv().get(pkg, {})
    for r in d["results"]:
        r.pop("equivalent", None); r.pop("reason", None); r.pop("untestable", None)
        if r["status"] == "survived" and str(r["id"]) in eq:
            r["reason"] = eq[str(r["id"])]
            if r["reason"].startswith("UNTESTABLE"): r["untestable"] = True
            else: r["equivalent"] = True
    d["counts"] = {k: sum(1 for r in d["results"] if r["status"] == k) for k in ("killed", "invalid", "survived", "timeout", "error")}
    d["counts"]["equivalent"] = sum(1 for r in d["results"] if r.get("equivalent"))
    d["counts"]["untestable"] = sum(1 for r in d["results"] if r.get("untestable"))
    return d


def summary(pkgs):
    rows = []
    for pkg in pkgs:
        d = finish(json.load(open(os.path.join(OUT_DIR, pkg.replace("/", "_") + ".json"))), pkg)
        c = d["counts"]
        real = c["survived"] - c["equivalent"] - c["untestable"]
        rows.append((pkg, d["generated"], d["run"], c["killed"], c["invalid"], c["survived"], c["equivalent"], c["untestable"], real, c["timeout"], c["error"]))
    print("| package | generated | run | killed | invalid | survived | equivalent | untestable | real survivors | timeouts | errors |")
    print("|---|---|---|---|---|---|---|---|---|---|---|")
    for r in rows: print("| " + " | ".join(str(x) for x in r) + " |")
    t = [sum(r[i] for r in rows) for i in range(1, 11)]
    print("| total | " + " | ".join(str(x) for x in t) + " |")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pkgs", nargs="+")
    ap.add_argument("--gno", default=os.environ.get("GNO", "D:/route/gnotools/bin/gno.exe"))
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--max", type=int, default=60, help="max mutants per package (0 = all)")
    ap.add_argument("--seed", type=int, default=1337)
    ap.add_argument("--timeout", type=int, default=300)
    ap.add_argument("--list", action="store_true", help="only count the mutants")
    ap.add_argument("--only", default="", help="comma separated mutant ids (re-run selected mutants)")
    ap.add_argument("--summary", action="store_true", help="print the per-package table from results/*.json and equivalent.json")
    a = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    if a.summary:
        return summary(a.pkgs)
    for pkg in a.pkgs:
        allm = list_mutants(pkg)
        sel = allm
        sampled = False
        if a.max and len(allm) > a.max:
            sel = sorted(random.Random(a.seed).sample(allm, a.max), key=lambda m: m["id"]); sampled = True
        if a.only:
            ids = {int(x) for x in a.only.split(",")}
            sel = [m for m in allm if m["id"] in ids]
        print(f"{pkg}: {len(allm)} mutants generated, running {len(sel)}", flush=True)
        if a.list: continue
        t0 = time.time()
        tmp = tempfile.mkdtemp(prefix="mut_")
        # one tree copy per worker
        trees = []
        for w in range(a.jobs):
            d = os.path.join(tmp, f"w{w}")
            os.makedirs(d)
            shutil.copytree(GNO_DIR, os.path.join(d, "gno"))
            shutil.copy(os.path.join(ROOT, "gnowork.toml"), os.path.join(d, "gnowork.toml"))
            if os.path.isdir(os.path.join(ROOT, "examples")):
                shutil.copytree(os.path.join(ROOT, "examples"), os.path.join(d, "examples"))
            trees.append(d)
        free = list(range(a.jobs))
        import threading
        lock = threading.Lock()

        def run(m):
            with lock: w = free.pop()
            try:
                tree = trees[w]
                pdir = os.path.join(tree, "gno", pkg)
                target = os.path.join(pdir, m["file"])
                orig = open(target, encoding="utf-8", newline="").read()
                with open(target, "w", encoding="utf-8", newline="") as f:
                    f.write(apply(os.path.join(GNO_DIR, pkg, m["file"]), m))
                s = time.time(); timed_out = False
                for attempt in range(12):  # parallel gno runs can collide on the shared module cache lock
                    try:
                        p = subprocess.run([a.gno, "test", "."], cwd=pdir, capture_output=True, text=True,
                                           timeout=a.timeout, encoding="utf-8", errors="replace")
                        rc, out = p.returncode, (p.stdout or "") + (p.stderr or "")
                    except subprocess.TimeoutExpired:
                        rc, out, timed_out = -1, "", True
                        break
                    if "modcache already locked" in out or "[setup failed]" in out:
                        time.sleep(1 + random.random() * 3)
                        continue
                    break
                else:
                    rc, out = 1, "INFRASTRUCTURE ERROR: gno test could not start (module cache lock)"
                with open(target, "w", encoding="utf-8", newline="") as f:
                    f.write(orig)
                r = dict(m); r.pop("mutated_line"); r["status"] = classify(rc, out, timed_out)
                r["seconds"] = round(time.time() - s, 1)
                ls = [l.strip() for l in out.strip().splitlines() if l.strip()]
                fl = [l for l in ls if l.startswith("--- FAIL")]
                r["detail"] = " | ".join((fl[:2] if fl else ls[:2]))[:300]
                print(f"  #{m['id']:4d} {m['file']}:{m['line']} {m['op']:8s} {r['status']}", flush=True)
                return r
            finally:
                with lock: free.append(w)

        with ThreadPoolExecutor(a.jobs) as ex:
            res = list(ex.map(run, sel))
        shutil.rmtree(tmp, ignore_errors=True)
        counts = {k: sum(1 for r in res if r["status"] == k) for k in ("killed", "invalid", "survived", "timeout", "error")}
        path = os.path.join(OUT_DIR, pkg.replace("/", "_") + ".json")
        if a.only and os.path.exists(path):  # merge re-runs into the existing file
            old = json.load(open(path))
            byid = {r["id"]: r for r in old["results"]}
            for r in res:
                prev = byid.get(r["id"], {})
                r["rerun"] = True
                byid[r["id"]] = r
            old["results"] = [byid[k] for k in sorted(byid)]
            json.dump(finish(old, pkg), open(path, "w"), indent=1)
        else:
            json.dump(finish({"package": pkg, "generated": len(allm), "run": len(sel), "sampled": sampled,
                       "seed": a.seed, "date": time.strftime("%Y-%m-%d"), "counts": counts,
                       "seconds": round(time.time() - t0), "results": res}, pkg), open(path, "w"), indent=1)
        print(f"{pkg}: generated={len(allm)} run={len(sel)} {counts} in {round(time.time()-t0)}s", flush=True)


if __name__ == "__main__":
    main()
