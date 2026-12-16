package coalkeys

import (
	"chain"
	"strings"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"
)

// Added after mutation testing (tools/mutate): behaviours no earlier test pinned.

var (
	mutAcct = chain.PackageAddress("gno.land/r/test/mutkeys")
	sgMut   = newSigner("keys-mutation", 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)
	hugeKey []byte
)

func mutRegister(cur realm, t *testing.T, leaf int, entries string) int64 {
	n := BatchCount(mutAcct) + 1
	return Register(cross(cur), mutAcct, int64(leaf), entries, signFor(sgMut, mutAcct, leaf, RegisterPayload(n, entries)))
}

func TestMutFormatHelpers(t *testing.T) {
	h := strings.Repeat("0", 63)
	if !isLowerHex64(h+"f") || !isLowerHex64(h+"9") || !isLowerHex64(h+"a") || isLowerHex64(h+"g") || isLowerHex64(h+"G") || isLowerHex64(h+"/") ||
		isLowerHex64(h+":") || isLowerHex64(h+"`") || isLowerHex64(h+"A") || isLowerHex64(h) {
		t.Fatal("isLowerHex64 must check the last character too")
	}
	for _, a := range []string{"z", "a", "0", "9", "a-z", strings.Repeat("a", maxAlgo)} {
		if !validAlgo(a) {
			t.Fatal("valid algo refused: " + a)
		}
	}
	for _, a := range []string{"", "{", "`", "/", ":", "A", "a_b", strings.Repeat("a", maxAlgo+1)} {
		if validAlgo(a) {
			t.Fatal("invalid algo accepted: " + a)
		}
	}
	for s, want := range map[string]bool{"1": true, "999999999": true, "100000000": true, "1000000000": false, "": false, "0": false, "01": false, "1a": false, "-1": false} {
		if _, ok := num(s); ok != want {
			t.Fatal("num(" + s + ")")
		}
	}
	if v, _ := num("999999999"); v != 999999999 {
		t.Fatal("num value")
	}
	if link("") != "/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalkeys" || link("ai") != "/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalkeys:ai" {
		t.Fatal("link")
	}
	if !hasLine("a\nb\nc", "a") || !hasLine("a\nb\nc", "b") || !hasLine("a\nb\nc", "c") || hasLine("a\nb\nc", "d") || hasLine("a\nb\nc", "") || hasLine("", "a") {
		t.Fatal("hasLine")
	}
}

func TestMutSetupSeal(cur realm, t *testing.T) {
	begin()
	defer end()
	as(mutAcct)
	testing.SetRealm(testing.NewUserRealm(mutAcct))
	a, b := roots(sgMut)
	coalseal.SealWithKey(cross(cur), a, b)
	testing.SkipHeights(40)
}

func TestMutRegisterMessages(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	e := keyEntry(1)
	mustAbort(t, "Register: invalid address", func() { Register(cross(cur), address("not-an-address"), 0, e, nil) })
	mustAbort(t, "a batch is 1 to 128 entries", func() { Register(cross(cur), mutAcct, 0, "", nil) })
	tooBig := strings.Repeat("a", 128*(maxEntry+1)+1)
	mustAbort(t, "a batch is 1 to 128 entries", func() { Register(cross(cur), mutAcct, 0, tooBig, nil) })
	// below the size limit the batch is parsed entry by entry and refused with the entry's own message
	for _, n := range []int{1, 128 * (maxEntry - 1), 128 * maxEntry, 128 * (maxEntry + 1)} {
		s := strings.Repeat("a", n)
		r := revive(func() { Register(cross(cur), mutAcct, 0, s, nil) })
		if r == nil || !strings.Contains(abortMsg(r), "entry 1 is not <algo>") {
			t.Fatal("a " + itoa(int64(n)) + " byte batch: " + abortMsg(r))
		}
	}
	over := strings.Repeat(e+"\n", 129)
	mustAbort(t, "at most 128 per batch", func() { Register(cross(cur), mutAcct, 0, over[:len(over)-1], nil) })
	if BatchCount(mutAcct) != 0 {
		t.Fatal("nothing registered")
	}
}

func TestMutOneByteAndHugeKeys(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	hugeKey = make([]byte, maxKeyLen)
	for j := range hugeKey {
		hugeKey[j] = byte(j * 7)
	}
	one := entryOf("z", []byte{7})
	big := entryOf("big", hugeKey)
	if mutRegister(cur, t, 0, joined(one, big, keyEntry(1))) != 1 {
		t.Fatal("first batch of the account")
	}
	if !IsRegistered(mutAcct, "z", []byte{7}) || !IsRegisteredDigest(mutAcct, "z", 1, sha([]byte{7}), kec([]byte{7})) {
		t.Fatal("a 1-byte key is a valid key")
	}
	if !IsRegistered(mutAcct, "big", hugeKey) {
		t.Fatal("a key of exactly 1,000,000 bytes is valid")
	}
	if IsRegistered(mutAcct, "big", append(append([]byte(nil), hugeKey...), 0)) || IsRegistered(mutAcct, "z", nil) || IsRegistered(mutAcct, "z", []byte{8}) {
		t.Fatal("other keys are not registered")
	}
	if IsRegisteredDigest(mutAcct, "z", 0, sha(nil), kec(nil)) || IsRegisteredDigest(address("bad"), "z", 1, sha([]byte{7}), kec([]byte{7})) {
		t.Fatal("length 0 and a bad address are never registered")
	}
}

func TestMutPagesOfTen(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	for leaf := 1; leaf <= 9; leaf++ {
		mutRegister(cur, t, leaf, keyEntry(3000+leaf))
	}
	if BatchCount(mutAcct) != 10 {
		t.Fatal("ten batches")
	}
	p := Render("account/" + string(mutAcct))
	if strings.Count(p, "- [batch") != 10 || strings.Contains(p, "[older]") {
		t.Fatal("exactly one full page has no older link: " + p)
	}
	mutRegister(cur, t, 10, keyEntry(3010))
	p = Render("account/" + string(mutAcct))
	if strings.Count(p, "- [batch") != 10 || !strings.Contains(p, "[older]") {
		t.Fatal("eleven batches: a second page: " + p)
	}
	if strings.Count(Render("account/"+string(mutAcct)+"/2"), "- [batch") != 1 {
		t.Fatal("page 2 has one batch")
	}
}
