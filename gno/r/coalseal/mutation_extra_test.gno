package coalseal

import (
	"chain"
	"strconv"
	"strings"
	"testing"
)

// Added after mutation testing (tools/mutate): behaviours no earlier test pinned.

func TestMutCheckPanicsOnError(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	// a registry error must abort the call (check), not let it carry on
	mustAbort(t, "rootSha must be 32 bytes", func() { SealWithKey(cross(cur), "zz", fill32(1)) })
	check(nil) // nil does not panic
}

func TestMutShortLinkHours(t *testing.T) {
	if short("0123456789abcdef") != "0123456789abcdef" {
		t.Fatal("16 characters are left whole")
	}
	if got := short("0123456789abcdefg"); got != "01234567…bcdefg" {
		t.Fatal("17 characters are shortened: " + got)
	}
	if link("") != "/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal" ||
		link("sealed") != "/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:sealed" {
		t.Fatal("link")
	}
	for blocks, want := range map[int64]string{0: "0 minutes", 1770: "118 minutes", 1785: "119 minutes", 1800: "2 hours", 1815: "2 hours", 21600: "24 hours"} {
		if got := hours(blocks); got != want {
			t.Fatal("hours(" + i(blocks) + ") = " + got + ", want " + want)
		}
	}
}

func TestMutPageParsing(t *testing.T) {
	type res struct {
		n  int
		ok bool
	}
	for path, want := range map[string]res{
		"sealed": {0, true}, "sealed/1": {0, true}, "sealed/2": {1, true}, "sealed/1000000": {999999, true},
		"sealed/0": {0, false}, "sealed/-1": {0, false}, "sealed/1000001": {0, false}, "sealed/x": {0, false},
		"sealed/": {0, false}, "sealedx": {0, false}, "events": {0, false},
	} {
		n, ok := page(path, "sealed")
		if n != want.n || ok != want.ok {
			t.Fatal("page(" + path + ") = " + strconv.Itoa(n) + "," + strconv.FormatBool(ok))
		}
	}
}

func TestMutPager(t *testing.T) {
	if p := pager("sealed", 0, pageSize); strings.Contains(p, "newer") || !strings.Contains(p, "[older]") || !strings.Contains(p, "sealed/2") {
		t.Fatal("first full page: " + p)
	}
	if p := pager("sealed", 0, pageSize-1); strings.Contains(p, "newer") || strings.Contains(p, "older") {
		t.Fatal("first short page: " + p)
	}
	if p := pager("sealed", 1, pageSize-1); !strings.Contains(p, "[newer]") || !strings.Contains(p, "sealed/1") || strings.Contains(p, "older") {
		t.Fatal("second short page: " + p)
	}
	if p := pager("events", 2, pageSize); !strings.Contains(p, "events/2") || !strings.Contains(p, "events/4") {
		t.Fatal("middle full page: " + p)
	}
}

func TestMutIsHex64(t *testing.T) {
	for _, c := range "09afAF" {
		if !isHex64(strings.Repeat(string(c), 64)) {
			t.Fatal("valid hex digit refused: " + string(c))
		}
	}
	for _, c := range "/:`g@G -" { // just outside each accepted range, plus others
		if isHex64(strings.Repeat(string(c), 63) + "0") {
			t.Fatal("invalid character accepted: " + string(c))
		}
		if isHex64("0" + strings.Repeat(string(c), 63)) {
			t.Fatal("invalid character accepted: " + string(c))
		}
	}
	if isHex64(strings.Repeat("a", 63)) || isHex64(strings.Repeat("a", 65)) {
		t.Fatal("length")
	}
}

func TestMutRotateAndAuthorizeLeafMessages(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	for _, l := range []int64{-1, 64} {
		mustAbort(t, "leaf must be in 0..63", func() { Rotate(cross(cur), tvAddr00, fill32(1), fill32(2), l, nil) })
	}
	// leaf 0 is in range for the realm; the registry refuses it for another reason
	r := revive(func() { Rotate(cross(cur), tvAddr00, fill32(1), fill32(2), 0, nil) })
	if r == nil || strings.Contains(abortMsg(r), "0..63") {
		t.Fatal("leaf 0 is in range: " + abortMsg(r))
	}
	r = revive(func() { Rotate(cross(cur), tvAddr00, fill32(1), fill32(2), 63, nil) })
	if r == nil || strings.Contains(abortMsg(r), "0..63") {
		t.Fatal("leaf 63 is in range: " + abortMsg(r))
	}
}

// Pages: a page holding exactly one row, a page that is exactly full, and the replaced column.
func TestMutSealedAndEventPages(cur realm, t *testing.T) {
	begin()
	defer end()
	n := 0
	for reg.Totals().Sealed%pageSize != 1 || reg.Totals().Sealed < pageSize+1 {
		a := chain.PackageAddress("gno.land/r/test/mutpage" + strconv.Itoa(n))
		sha, kec := hx(tsum([]byte("mutpage-sha"+strconv.Itoa(n)))), hx(tsum([]byte("mutpage-kec"+strconv.Itoa(n))))
		n++
		as(a)
		testing.SetRealm(testing.NewUserRealm(a))
		SealWithKey(cross(cur), sha, kec)
	}
	total := reg.Totals().Sealed
	last := total / pageSize // 0-based page holding exactly one row
	one := Render("sealed/" + strconv.Itoa(last+1))
	if strings.Contains(one, "None.") || strings.Count(one, "\n| [") != 1 || strings.Contains(one, "older") || !strings.Contains(one, "newer") {
		t.Fatal("page with exactly one row: " + one)
	}
	full := Render("sealed")
	if strings.Count(full, "\n| [") != pageSize || !strings.Contains(full, "[older]") || strings.Contains(full, "[newer]") {
		t.Fatal("full first page: " + full)
	}
	if !strings.Contains(Render("sealed/"+strconv.Itoa(last+2)), "None.") {
		t.Fatal("page past the end")
	}
	// events: every row shows its replaced column exactly as the registry reports it
	evs := reg.Events(0, pageSize)
	ev := Render("events")
	sawReplaced, sawPlain := false, false
	for _, e := range evs {
		rep := "-"
		if e.ReplacedRoot != "" {
			rep = e.ReplacedKind + " " + short(e.ReplacedRoot)
			sawReplaced = true
		} else {
			sawPlain = true
		}
		if !strings.Contains(ev, " | "+i(e.CommitHeight)+" | "+rep+" |\n") {
			t.Fatal("events row for seq " + strconv.FormatUint(e.Seq, 10) + " lacks '" + rep + "'")
		}
	}
	if !sawReplaced || !sawPlain {
		t.Fatal("the shared state should contain both replaced and plain events")
	}
}
