// PKGPATH: gno.land/r/test/probe3
package probe3

// The canary sings at block 1 with exactly 1 ugnot in escrow. Trip height 1 is the smallest possible one:
// it must count as demonstrated, close the bounty, render as sung, and the 1 ugnot must be paid.

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
)

const funder = address("g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh")

func main(cur realm) {
	pkg := chain.PackageAddress("gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3")
	_, _, s1 := coalcanary3.S1()
	testing.SetHeight(1)
	testing.SetOriginCaller(funder)
	testing.SetRealm(testing.NewUserRealm(funder))
	testing.SetOriginSend(chain.Coins{{"ugnot", 1}})
	testing.IssueCoins(pkg, chain.Coins{{"ugnot", 1}})
	coalcanary3.Fund(cross(cur))
	testing.SetOriginSend(nil)
	println("silent:", coalcanary3.Demonstrated(), coalcanary3.TripHeight(), coalcanary3.Escrow())

	testing.SetOriginCaller(s1)
	testing.SetRealm(testing.NewUserRealm(s1))
	coalcanary3.Sing(cross(cur))
	println("sung:", coalcanary3.Demonstrated(), coalcanary3.TripHeight(), coalcanary3.Escrow())
	println("paid:", banker.NewReadonlyBanker().GetCoin(s1, "ugnot"), "realm:", banker.NewReadonlyBanker().GetCoin(pkg, "ugnot"))
	home := coalcanary3.Render("")
	ai := coalcanary3.Render("ai")
	println(strings.Contains(home, "SUNG at block 1 by"), strings.Contains(home, "paid 0.000001 GNOT"), strings.Contains(home, "Silent"))
	println(strings.Contains(ai, "\"demonstrated\":true"), strings.Contains(ai, "\"trip_height\":1,"), strings.Contains(ai, "\"paid_out_ugnot\":1}"))

}

// Output:
// silent: false 0 1
// sung: true 1 0
// paid: 1 realm: 0
// true true false
// true true true
