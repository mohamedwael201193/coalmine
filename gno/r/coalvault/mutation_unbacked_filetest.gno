// PKGPATH: gno.land/r/test/probe3
package probe3

// Coins claimed in the transaction but never received by the realm must not be credited: the backing
// check aborts the whole call.

import (
	"chain"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault"
)

const user = address("g1vdshymmvta047h6lta047h6lta047h6l2asz94")

func main(cur realm) {
	testing.SetOriginCaller(user)
	testing.SetRealm(testing.NewUserRealm(user))
	testing.SetOriginSend(chain.Coins{{"ugnot", 7000}}) // never issued to the realm
	coalvault.Deposit(cross(cur))
	println("fail: unbacked deposit accepted")
}

// Error:
// invariant violated: bank 0 < owed 7000
