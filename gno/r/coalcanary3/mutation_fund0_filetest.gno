// PKGPATH: gno.land/r/test/probe6
package probe6

// Attaching 0 ugnot is not a funding.

import (
	"chain"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
)

const funder = address("g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh")

func main(cur realm) {
	testing.SetOriginCaller(funder)
	testing.SetRealm(testing.NewUserRealm(funder))
	testing.SetOriginSend(chain.Coins{{"ugnot", 0}})
	coalcanary3.Fund(cross(cur))
	println("fail: zero accepted")
}

// Error:
// Fund: send a positive amount of ugnot only
