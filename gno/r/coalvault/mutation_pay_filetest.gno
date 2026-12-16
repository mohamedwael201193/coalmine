// PKGPATH: gno.land/r/test/probe2
package probe2

// A fresh vault (a filetest has its own state, untripped): the smallest possible request, 1 ugnot, is
// really paid at Settle, and the smallest possible deposit, 1 ugnot, is accepted.

import (
	"chain"
	"chain/banker"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault"
)

const (
	user = address("g1vdshymmvta047h6lta047h6lta047h6l2asz94")
	dest = address("g1veex2umgta047h6lta047h6lta047h6lthkk3k")
)

func main(cur realm) {
	realmAddr := chain.PackageAddress("gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault")
	testing.SetOriginCaller(user)
	testing.SetRealm(testing.NewUserRealm(user))
	testing.SetOriginSend(chain.Coins{{"ugnot", 1}})
	testing.IssueCoins(realmAddr, chain.Coins{{"ugnot", 1}})
	coalvault.Deposit(cross(cur))
	testing.SetOriginSend(nil)
	id := coalvault.Request(cross(cur), dest, 1)
	println("request id", id, "balance", coalvault.BalanceOf(user))
	testing.SkipHeights(30)
	println("settle:", coalvault.Settle(cross(cur), id))
	println("dest holds", banker.NewReadonlyBanker().GetCoin(dest, "ugnot"), "vault holds", banker.NewReadonlyBanker().GetCoin(realmAddr, "ugnot"))
}

// Output:
// request id 1 balance 0
// settle: paid
// dest holds 1 vault holds 0
