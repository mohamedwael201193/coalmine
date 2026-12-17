package coaltips

import (
	"testing"
)

const maxInt64 = int64(9223372036854775807)

// Runs after TestWithdrawReplayFails (file order): tvAddr00 holds a final seal and a 3,000,000 ugnot jar,
// leaves 1 and 2 are still unused.

// The smallest tip (1 ugnot) is accepted; 0 ugnot is refused.
func TestTipSmallestAndZero(cur realm, t *testing.T) {
	begin()
	defer end()
	asPaying(carol, 1)
	testing.SetRealm(testing.NewUserRealm(carol))
	testing.SetOriginSend(chainCoins("ugnot", 0))
	mustAbort(t, "positive amount", func() { Tip(cross(cur), tvAddr00) })
	testing.SetOriginSend(chainCoins("ugnot", 1))
	before := BalanceOf(tvAddr00)
	Tip(cross(cur), tvAddr00)
	if BalanceOf(tvAddr00) != before+1 {
		t.Fatal("a 1 ugnot tip must be accepted")
	}
	testing.SetOriginSend(nil)
}

// The all-time counter may reach exactly the int64 maximum, and never wrap past it.
func TestTipCounterOverflowBoundary(cur realm, t *testing.T) {
	begin()
	defer end()
	savedTipped, savedOwed, savedJar := tipped, owed, BalanceOf(tvAddr00)
	asPaying(carol, 6)
	testing.SetRealm(testing.NewUserRealm(carol))
	tipped = maxInt64 - 5
	testing.SetOriginSend(chainCoins("ugnot", 5))
	Tip(cross(cur), tvAddr00) // lands exactly on the maximum
	if tipped != maxInt64 {
		t.Fatal("tipped must reach the maximum exactly")
	}
	testing.SetOriginSend(chainCoins("ugnot", 1))
	mustAbort(t, "amount overflow", func() { Tip(cross(cur), tvAddr00) })
	if tipped != maxInt64 {
		t.Fatal("tipped must not wrap")
	}
	testing.SetOriginSend(nil)
	tipped, owed = savedTipped, savedOwed
	jars.Set(string(tvAddr00), savedJar)
}

// The backing check passes at exactly bank == owed and aborts one ugnot below (coins claimed but never received).
func TestAssertBackedBoundary(cur realm, t *testing.T) {
	begin()
	defer end()
	savedTipped, savedOwed, savedJar := tipped, owed, BalanceOf(tvAddr00)
	as(carol)
	testing.SetRealm(testing.NewUserRealm(carol))
	testing.SetOriginSend(chainCoins("ugnot", 7)) // no IssueCoins: the bank does not grow
	owed = bank() - 7
	Tip(cross(cur), tvAddr00) // owed == bank afterwards: still backed
	if owed != bank() {
		t.Fatal("setup")
	}
	owed = bank() - 6
	mustAbort(t, "invariant violated", func() { Tip(cross(cur), tvAddr00) }) // owed == bank + 1
	testing.SetOriginSend(nil)
	tipped, owed = savedTipped, savedOwed
	jars.Set(string(tvAddr00), savedJar)
}

// A withdrawal of 1 ugnot is valid, and so is one of the whole remaining jar (signed with leaves 1 and 2).
func TestWithdrawSmallestAndWholeJar(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	before := bal(fresh)
	one := sg.Sign(withdrawMsg(tvAddr00, fresh, 1, 1), 1)
	Withdraw(cross(cur), tvAddr00, fresh, 1, 1, one)
	if bal(fresh) != before+1 {
		t.Fatal("1 ugnot must be paid")
	}
	rest := BalanceOf(tvAddr00)
	all := sg.Sign(withdrawMsg(tvAddr00, fresh, rest, 2), 2)
	Withdraw(cross(cur), tvAddr00, fresh, rest, 2, all)
	if BalanceOf(tvAddr00) != 0 || bal(fresh) != before+1+rest {
		t.Fatal("the whole jar must be withdrawable")
	}
}
