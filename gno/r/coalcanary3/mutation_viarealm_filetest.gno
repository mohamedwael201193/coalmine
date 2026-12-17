// PKGPATH: gno.land/r/test/middleman2
package middleman2

// A realm cannot fund the canary on a user's behalf: Fund is a direct user call.

import (
	"chain"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
)

func main(cur realm) {
	testing.SetOriginSend(chain.Coins{{"ugnot", 1000}})
	coalcanary3.Fund(cross(cur))
	println("fail: a realm funded")
}

// Error:
// Fund: direct user call (maketx call -send) only
