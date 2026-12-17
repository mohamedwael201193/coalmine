// PKGPATH: gno.land/r/test/probe7
package probe7

// After a song at block 1 the bounty is closed: funding is refused.

import (
	"chain"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
)

const funder = address("g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh")

func main(cur realm) {
	_, _, s1 := coalcanary3.S1()
	testing.SetHeight(1)
	testing.SetOriginCaller(s1)
	testing.SetRealm(testing.NewUserRealm(s1))
	coalcanary3.Sing(cross(cur))
	testing.SetOriginCaller(funder)
	testing.SetRealm(testing.NewUserRealm(funder))
	testing.SetOriginSend(chain.Coins{{"ugnot", 1}})
	coalcanary3.Fund(cross(cur))
	println("fail: funded after the song")
}

// Error:
// Fund: the canary has already sung; the bounty is closed
