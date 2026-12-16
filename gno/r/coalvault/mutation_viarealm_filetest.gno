// PKGPATH: gno.land/r/test/middleman
package middleman

// A realm cannot deposit on a user's behalf: deposits must be a direct user call.

import (
	"chain"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault"
)

func main(cur realm) {
	realmAddr := chain.PackageAddress("gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault")
	testing.SetOriginSend(chain.Coins{{"ugnot", 1000}})
	testing.IssueCoins(realmAddr, chain.Coins{{"ugnot", 1000}})
	coalvault.Deposit(cross(cur))
	println("fail: a realm deposited")
}

// Error:
// deposits must be a direct user call (maketx call -send ...ugnot)
