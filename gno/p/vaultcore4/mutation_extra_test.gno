package vaultcore4

import (
	"strings"
	"testing"
)

// Added after mutation testing (tools/mutate): behaviours no earlier test pinned.

func TestMutConfigBoundaries(t *testing.T) {
	for _, c := range []Config{{Label: "x", W: 1, MaxPending: 1}, {Label: "x", W: 1, MaxPending: 64}} {
		if _, err := New(c); err != nil {
			t.Fatal("valid boundary config refused: " + err.Error())
		}
	}
}

func TestMutTripBoundaries(t *testing.T) {
	v := newV(t)
	if v.Trip(0) || v.Trip(-5) || v.TripHeight() != 0 || v.Tripped(100) {
		t.Fatal("a non-positive trip height must not trip")
	}
	if !v.Trip(1) || v.TripHeight() != 1 {
		t.Fatal("trip height 1 is valid and Trip reports true")
	}
	if v.Trip(7) || v.TripHeight() != 1 {
		t.Fatal("the first trip height sticks")
	}
	if v.Tripped(0) || !v.Tripped(1) || !v.Tripped(2) {
		t.Fatal("Tripped is true from the trip height on")
	}
}

func TestMutAmountBoundaries(t *testing.T) {
	v := newV(t)
	mustErrHas(t, v.Deposit(alice, 0, 1), "positive", "zero deposit")
	mustOK(t, v.Deposit(alice, 1, 1), "deposit of 1")
	_, err := v.Request(alice, false, dest, 0, 1)
	mustErrHas(t, err, "positive", "zero request")
	id, err := v.Request(alice, false, dest, 1, 1) // the whole balance
	mustOK(t, err, "request of the entire balance")
	_, err = v.Settle(id, 1, true)
	mustOK(t, err, "void it")
	mustErrHas(t, v.CheckSpend(alice, dest, 0), "positive", "zero spend")
	mustOK(t, v.CheckSpend(alice, dest, 1), "spend of 1 equal to the balance")
	_, err = v.Spend(alice, dest, 1, 0, 2)
	mustOK(t, err, "spend of the entire balance")
	inv(t, v) // an account with balance 0 is valid
	mustErrHas(t, v.CheckSpend(alice, dest, 1), "insufficient", "balance is gone")
}

func TestMutDepositOverflowIsExact(t *testing.T) {
	v := newV(t)
	mustOK(t, v.Deposit(alice, maxInt64-5, 1), "deposit")
	mustOK(t, v.Deposit(alice, 5, 1), "up to exactly the maximum")
	mustErrHas(t, v.Deposit(alice, 1, 1), "overflow", "one more")
	// the all-time deposit total is checked on its own: pay almost everything out, balance is small again
	w := newV(t)
	mustOK(t, w.Deposit(alice, maxInt64-5, 1), "deposit")
	_, err := w.Spend(alice, dest, maxInt64-5, 0, 2)
	mustOK(t, err, "spend it all")
	mustErrHas(t, w.Deposit(bob, 6, 3), "overflow", "all-time total would pass the maximum")
	mustOK(t, w.Deposit(bob, 5, 3), "all-time total exactly at the maximum")
}

func TestMutListsReturnEveryRow(t *testing.T) {
	v := newV(t)
	for _, a := range []address{alice, bob, carol} {
		mustOK(t, v.Deposit(a, 1000, 1), "deposit")
	}
	_, _ = v.Request(alice, false, dest, 10, 2)
	_, _ = v.Request(bob, false, dest, 10, 3)
	_, _ = v.Request(carol, false, dest, 10, 4)
	v.RecordRefusal(alice, dest, 1, "r", 5)
	v.RecordRefusal(bob, dest, 2, "r", 6)
	v.RecordRefusal(carol, dest, 3, "r", 7)
	if got := v.Accounts(0, 10); len(got) != 3 || got[0] != alice || got[1] != carol || got[2] != bob {
		t.Fatal("Accounts")
	}
	if got := v.Accounts(1, 10); len(got) != 2 {
		t.Fatal("Accounts offset")
	}
	if got := v.Outflows(0, 10); len(got) != 3 || got[0].ID != 3 || got[2].ID != 1 {
		t.Fatal("Outflows newest first")
	}
	if got := v.Thieves(0, 10); len(got) != 3 || got[0].Seq != 3 || got[2].Seq != 1 {
		t.Fatal("Thieves newest first")
	}
	if got := v.Outflows(1, 1); len(got) != 1 || got[0].ID != 2 {
		t.Fatal("Outflows paging")
	}
}

func TestMutInvariantsDetectEachCorruption(t *testing.T) {
	build := func() *Vault {
		v := newV(t)
		for _, a := range []address{alice, bob} {
			mustOK(t, v.Deposit(a, 1000, 1), "deposit")
			_, err := v.Request(a, false, dest, 100, 2)
			mustOK(t, err, "request")
		}
		inv(t, v)
		return v
	}
	cases := []struct {
		name, want string
		do         func(v *Vault)
	}{
		{"negative balance", "negative balance", func(v *Vault) { v.get(alice).balance = -1 }},
		{"pending cap", "pending cap", func(v *Vault) { v.get(alice).pending = make([]uint64, 9) }},
		{"unknown pending id", "dangling", func(v *Vault) { v.get(alice).pending = append(v.get(alice).pending, 99) }},
		{"pending id not pending", "dangling", func(v *Vault) { v.outflows.Get(idKey(1)).(*outflow).status = StatusSettled }},
		{"pending id of another account", "dangling", func(v *Vault) { v.outflows.Get(idKey(1)).(*outflow).from = bob }},
		{"balance total", "balance total", func(v *Vault) { v.totBalance++ }},
		{"outflow pending but listed nowhere", "pending total", func(v *Vault) {
			v.outflows.Set(idKey(50), &outflow{id: 50, kind: OutRequest, from: alice, to: dest, amount: 7, status: StatusPending, leaf: -1})
		}},
		{"pending listed but its outflow is not pending", "pending total", func(v *Vault) { v.totPending += 3; v.totDeposit += 3 }},
		{"conservation", "conservation", func(v *Vault) { v.totDeposit++ }},
	}
	for _, c := range cases {
		v := build()
		c.do(v)
		mustErrHas(t, v.CheckInvariants(), c.want, c.name)
	}
	// two corrupt accounts: the FIRST violation found (address order) is the one reported
	v := build()
	v.get(alice).pending = make([]uint64, 9)
	v.get(bob).balance = -1
	mustErrHas(t, v.CheckInvariants(), "pending cap exceeded: "+string(alice), "pending cap first")
	v = build()
	v.get(alice).pending = append(v.get(alice).pending, 99)
	v.get(bob).balance = -1
	mustErrHas(t, v.CheckInvariants(), "dangling pending id for "+string(alice), "dangling first")
	// the corruption of the SECOND account is found too, and the first reported wins
	v = build()
	v.get(bob).balance = -1
	mustErrHas(t, v.CheckInvariants(), "negative balance for "+string(bob), "second account")
	v.get(alice).balance = -1
	mustErrHas(t, v.CheckInvariants(), "negative balance for "+string(alice), "first account is reported first")
}

func TestMutLinksAndTripLine(t *testing.T) {
	v := newV(t)
	ctx := RenderCtx{RealmPath: "gno.land/r/x/coalvault", SealPath: "gno.land/r/x/coalseal", TripSource: "canary"}
	if v.link(ctx, "") != "/r/x/coalvault" || v.link(ctx, "a") != "/r/x/coalvault:a" ||
		v.sealLink(ctx, "") != "/r/x/coalseal" || v.sealLink(ctx, "b") != "/r/x/coalseal:b" {
		t.Fatal("links")
	}
	if gnowebPath("nopath") != "nopath" || gnowebPath("gno.land/r/x") != "/r/x" {
		t.Fatal("gnowebPath")
	}
	if !strings.HasPrefix(v.tripLine(ctx), "not tripped") {
		t.Fatal("not tripped: " + v.tripLine(ctx))
	}
	ctx.PendingTrip = 1
	if !strings.Contains(v.tripLine(ctx), "TRIPPED at the source at block 1 (canary);") {
		t.Fatal("pending trip at height 1: " + v.tripLine(ctx))
	}
	v.Trip(5)
	ctx.Height = 5
	if !strings.Contains(v.tripLine(ctx), "TRIPPED at block 5") {
		t.Fatal("tripped: " + v.tripLine(ctx))
	}
}

func TestMutShortPageArgPagerJS(t *testing.T) {
	if short("0123456789abcdef") != "0123456789abcdef" || short("0123456789abcdefg") != "01234567…bcdefg" {
		t.Fatal("short")
	}
	type res struct {
		n  int
		ok bool
	}
	for path, want := range map[string]res{
		"x": {0, true}, "x/1": {0, true}, "x/1000000": {999999, true}, "x/0": {0, false}, "x/1000001": {0, false}, "x/q": {0, false}, "xy": {0, false},
	} {
		if n, ok := pageArg(path, "x"); n != want.n || ok != want.ok {
			t.Fatal("pageArg " + path)
		}
	}
	v := newV(t)
	ctx := RenderCtx{RealmPath: "gno.land/r/x/coalvault"}
	if v.pager(ctx, "n", 0, PageSize-1) != "" {
		t.Fatal("no links, no output")
	}
	if p := v.pager(ctx, "n", 0, PageSize); p != "[older](/r/x/coalvault:n/2)\n" {
		t.Fatal("first full page: " + p)
	}
	if p := v.pager(ctx, "n", 1, PageSize-1); p != "[newer](/r/x/coalvault:n/1) \n" {
		t.Fatal("last page: " + p)
	}
	if p := v.pager(ctx, "n", 1, PageSize); p != "[newer](/r/x/coalvault:n/1) [older](/r/x/coalvault:n/3)\n" {
		t.Fatal("middle page: " + p)
	}
	if js(" ") != "\" \"" || js("\x1f") != "\"\\u001f\"" || js("a\"b\\c\nd") != "\"a\\\"b\\\\c\\nd\"" {
		t.Fatal("js escaping: " + js(" ") + js("\x1f"))
	}
}

func mutVault(t *testing.T) (*Vault, RenderCtx) {
	v := newV(t)
	mustOK(t, v.Deposit(alice, 5000000, 10), "alice")
	mustOK(t, v.Deposit(bob, 2000000, 10), "bob")
	_, err := v.Request(alice, false, dest, 1000000, 10) // 1
	mustOK(t, err, "r1")
	_, err = v.Request(alice, false, dest, 500000, 11) // 2
	mustOK(t, err, "r2")
	_, err = v.Request(bob, false, dest, 1000, 1) // 3, voided at height 1 below
	mustOK(t, err, "r3")
	_, err = v.Settle(3, 1, true)
	mustOK(t, err, "void r3")
	_, err = v.Spend(alice, dest, 100, 3, 20) // 4
	mustOK(t, err, "spend")
	v.RecordRefusal(alice, dest, 5, "sealed", 30)
	v.RecordRefusal(bob, dest, 6, "sealed", 31)
	ctx := RenderCtx{
		RealmPath: "gno.land/r/test/coalvault", SealPath: "gno.land/r/test/coalseal", Network: "TESTNET (x)", ChainID: "x", Height: 50,
		Bank: 7000000, TripSource: "canary", K: 40, D2: 20,
		SealOf: func(a address) SealInfo {
			if a == alice {
				return SealInfo{Bound: true, Final: false, Kind: "key", BindHeight: 45, FinalAt: 85, RootShaHex: strings.Repeat("a", 64), RootKecHex: strings.Repeat("b", 64), LeavesUsed: 2, Epoch: 1}
			}
			if a == dest {
				return SealInfo{Bound: true, Final: true, Kind: "xpub", BindHeight: 1, FinalAt: 21}
			}
			return SealInfo{}
		},
	}
	return v, ctx
}

func has(t *testing.T, s, want, what string) {
	if !strings.Contains(s, want) {
		t.Fatal(what + ": missing '" + want + "' in: " + s)
	}
}

func lacks(t *testing.T, s, bad, what string) {
	if strings.Contains(s, bad) {
		t.Fatal(what + ": unexpected '" + bad + "' in: " + s)
	}
}

func TestMutRenderAccountAndOutflow(t *testing.T) {
	v, ctx := mutVault(t)
	// an account that exists in the vault but has no seal still gets its page
	has(t, v.Render("account/"+string(bob), ctx), "| Free balance |", "bob exists, no seal")
	has(t, v.Render("account/"+string(bob), ctx), "none: a normal-key withdrawal waits 30 blocks", "bob no seal")
	// a sealed address that never used the vault gets its page too
	has(t, v.Render("account/"+string(dest), ctx), "| Seal (coalseal) | xpub proof, final since block 21 |", "sealed only")
	has(t, v.Render("account/"+string(carol), ctx), "No record", "unknown")
	a := v.Render("account/"+string(alice), ctx)
	has(t, a, "provisional until block 85", "alice provisional")
	has(t, a, "| Keys used / rotations | 2 of 64 / 1 |", "alice leaves")
	has(t, a, "## Pending outflows", "two pending")
	has(t, a, "| [2](/r/test/coalvault:outflow/2) |", "pending row")
	// exactly one pending outflow still lists it; none lists nothing
	if _, err := v.Settle(1, 40, false); err != nil {
		t.Fatal(err.Error())
	}
	has(t, v.Render("account/"+string(alice), ctx), "## Pending outflows", "one pending")
	if _, err := v.Settle(2, 41, false); err != nil {
		t.Fatal(err.Error())
	}
	lacks(t, v.Render("account/"+string(alice), ctx), "## Pending outflows", "no pending")

	// outflow pages: reason only on a voided one, closed height only when closed (here: 1, and 40)
	o3 := v.Render("outflow/3", ctx)
	has(t, o3, "| Reason | account sealed in coalseal |", "void reason")
	has(t, o3, "| Closed at | 1 |", "closed at height 1")
	o1 := v.Render("outflow/1", ctx)
	lacks(t, o1, "| Reason |", "settled has no reason")
	has(t, o1, "| Closed at | 40 |", "settled closed")
	has(t, o1, "| Settleable from | 40 |", "request shows settle height")
	o4 := v.Render("outflow/4", ctx)
	has(t, o4, "| One-time key (leaf) | 3 |", "spend shows leaf")
	lacks(t, o4, "Settleable from", "spend has no settle height")
	w, ctx2 := mutVault(t)
	lacks(t, w.Render("outflow/1", ctx2), "Closed at", "a pending outflow is not closed")
	lacks(t, w.Render("outflow/1", ctx2), "| Reason |", "a pending outflow has no reason")
}

func TestMutRenderHomeAndLists(t *testing.T) {
	v, ctx := mutVault(t)
	h := v.Render("", ctx)
	has(t, h, "| Fully backed | yes |", "bank above liabilities")
	has(t, h, "| Accounts | 2 |", "accounts")
	has(t, h, "| Hall of Thieves entries | 2 |", "thieves")
	// bank exactly equal to liabilities is backed
	ctx.Bank = v.Totals().Liabilities
	has(t, v.Render("", ctx), "| Fully backed | yes |", "bank equals liabilities")
	has(t, v.Render("ai", ctx), "\"backed\":true", "json bank equals liabilities")
	ctx.Bank--
	has(t, v.Render("", ctx), "| Fully backed | NO |", "bank one short")
	has(t, v.Render("ai", ctx), "\"backed\":false", "json bank one short")

	// exactly one outflow: the table, not "None yet"
	one := newV(t)
	mustOK(t, one.Deposit(alice, 100, 1), "d")
	_, _ = one.Request(alice, false, dest, 10, 1)
	has(t, one.Render("", ctx), "| [1](", "one outflow on the home page")
	lacks(t, one.Render("", ctx), "None yet.", "one outflow on the home page")
	has(t, one.Render("outflows", ctx), "| [1](", "one outflow on its page")
	lacks(t, one.Render("outflows", ctx), "None.", "one outflow on its page")
	has(t, newV(t).Render("", ctx), "None yet.", "no outflow")
	has(t, newV(t).Render("outflows", ctx), "None.", "no outflow page")
	has(t, one.Render("accounts", ctx), "- ["+string(alice)+"]", "one account")
	lacks(t, one.Render("accounts", ctx), "None.", "one account")
	lacks(t, one.Render("outflows", ctx), "older", "single short page has no pager")
	lacks(t, one.Render("outflows", ctx), "newer", "single short page has no pager")
}

func TestMutRenderFullPagesAndJSONLists(t *testing.T) {
	v := newV(t)
	mustOK(t, v.Deposit(alice, 1000000000, 1), "d")
	for n := 0; n < PageSize+2; n++ {
		if _, err := v.Request(alice, false, dest, 1, 1); err != nil && n < v.cfg.MaxPending {
			t.Fatal(err.Error())
		}
		v.RecordRefusal(alice, dest, int64(n+1), "sealed", int64(n+1))
		_, _ = v.Spend(alice, dest, 1, 0, int64(n+1))
	}
	ctx := RenderCtx{RealmPath: "gno.land/r/x/coalvault", SealPath: "gno.land/r/x/coalseal", Network: "n", ChainID: "x", Height: 99, Bank: 1 << 40, TripSource: "s"}
	for _, name := range []string{"outflows", "thieves"} {
		p := v.Render(name, ctx)
		has(t, p, "[older](/r/x/coalvault:"+name+"/2)", name+" first page is full")
		lacks(t, p, "[newer]", name+" first page")
		p2 := v.Render(name+"/2", ctx)
		has(t, p2, "[newer](/r/x/coalvault:"+name+"/1)", name+" second page")
		lacks(t, p2, "[older]", name+" second page is short")
	}
	// the JSON lists: separators between elements, none before the first
	j := v.Render("ai", ctx)
	has(t, j, "\"recent_outflows\":[{\"id\"", "first outflow")
	has(t, j, "},{\"id\"", "second outflow")
	has(t, j, "\"recent_thieves\":[{\"seq\"", "first thief")
	has(t, j, "},{\"seq\"", "second thief")
	lacks(t, j, "[,", "no leading comma")
	if strings.Count(j, "},{\"id\"") != 19 || strings.Count(j, "},{\"seq\"") != 19 { // lists are capped at 20
		t.Fatal("every element but the first has exactly one comma before it")
	}

	w, ctx2 := mutVault(t)
	aj := w.Render("ai/account/"+string(alice), ctx2)
	has(t, aj, "\"pending\":[{\"id\":1", "first pending")
	has(t, aj, "},{\"id\":2", "second pending")
	lacks(t, aj, "[,", "no leading comma")
}
