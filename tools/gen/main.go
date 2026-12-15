// Reference + vector generator for the Coalmine Gno packages (offline).
//
//	cd tools/gen && GOFLAGS=-mod=mod GOPROXY=off go run .
//
// It writes:
//
//	gno/p/bip32proof/wtable.gno       signed w=4 window table of G, base64 string (entry 8*j+d-1 = d*2^(4j)*G)
//	gno/p/bip32proof/vectors_test.gno   BIP-32 / SHA-512 / HMAC / mnemonic / ECDSA test vectors
//	gno/p/lamport/vectors_test.gno    one full Lamport vector (Go reference signer)
//
// References: gno's own tm2 secp256k1/hd/bip39 (via go.mod replace), Go stdlib sha512/hmac/sha256,
// x/crypto legacy Keccak-256. Only the public BIP-39 test mnemonic and throwaway deterministic keys are used.
package main

import (
	"encoding/base64"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"math/big"
	"os"
	"strings"

	"golang.org/x/crypto/sha3"

	"github.com/gnolang/gno/tm2/pkg/crypto/bip39"
	"github.com/gnolang/gno/tm2/pkg/crypto/hd"
	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
)

const outKeyproof = "../../gno/p/bip32proof/"
const outLamport = "../../gno/p/lamport/"

var P, _ = new(big.Int).SetString("FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F", 16)
var N, _ = new(big.Int).SetString("FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141", 16)
var GX, _ = new(big.Int).SetString("79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798", 16)
var GY, _ = new(big.Int).SetString("483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8", 16)
var G = pt{x: GX, y: GY}

type pt struct {
	x, y *big.Int
	inf  bool
}

func add(a, b pt) pt {
	if a.inf {
		return b
	}
	if b.inf {
		return a
	}
	var l *big.Int
	if a.x.Cmp(b.x) == 0 {
		if new(big.Int).Mod(new(big.Int).Add(a.y, b.y), P).Sign() == 0 {
			return pt{inf: true}
		}
		n := new(big.Int).Mul(a.x, a.x)
		n.Mul(n, big.NewInt(3))
		d := new(big.Int).Lsh(a.y, 1)
		l = n.Mul(n, d.ModInverse(d, P))
		l.Mod(l, P)
	} else {
		n := new(big.Int).Sub(b.y, a.y)
		d := new(big.Int).Sub(b.x, a.x)
		d.Mod(d, P)
		l = n.Mul(n, d.ModInverse(d, P))
		l.Mod(l, P)
	}
	x := new(big.Int).Mul(l, l)
	x.Sub(x, a.x).Sub(x, b.x).Mod(x, P)
	y := new(big.Int).Sub(a.x, x)
	y.Mul(y, l).Sub(y, a.y).Mod(y, P)
	return pt{x: x, y: y}
}

func mul(k *big.Int, g pt) pt {
	r := pt{inf: true}
	for i := k.BitLen() - 1; i >= 0; i-- {
		r = add(r, r)
		if k.Bit(i) == 1 {
			r = add(r, g)
		}
	}
	return r
}

func ser(p pt) []byte {
	out := make([]byte, 33)
	out[0] = 2 + byte(p.y.Bit(0))
	p.x.FillBytes(out[1:])
	return out
}

func hm(key, data []byte) []byte {
	m := hmac.New(sha512.New, key)
	m.Write(data)
	return m.Sum(nil)
}
func u32(i uint32) []byte { b := make([]byte, 4); binary.BigEndian.PutUint32(b, i); return b }
func h32(b *big.Int) []byte { return b.FillBytes(make([]byte, 32)) }
func hx(b []byte) string    { return hex.EncodeToString(b) }
func must(err error) {
	if err != nil {
		panic(err)
	}
}
func check(ok bool, what string) {
	if !ok {
		panic("CHECK FAILED: " + what)
	}
}
func unhex(s string) []byte { b, err := hex.DecodeString(s); must(err); return b }

func limbs(x *big.Int) string {
	m := new(big.Int).SetUint64(^uint64(0))
	parts := []string{}
	t := new(big.Int).Set(x)
	for i := 0; i < 4; i++ {
		parts = append(parts, fmt.Sprintf("0x%x", new(big.Int).And(t, m).Uint64()))
		t.Rsh(t, 64)
	}
	return "{" + strings.Join(parts, ", ") + "}"
}

// ---- BIP-32 (own big.Int implementation, cross-checked against published vectors and gno hd) ----

type node struct {
	k     *big.Int
	pub   []byte
	chain []byte
}

func master(seed []byte) node {
	I := hm([]byte("Bitcoin seed"), seed)
	k := new(big.Int).SetBytes(I[:32])
	return node{k, ser(mul(k, G)), I[32:]}
}

func child(n node, idx uint32) node {
	var data []byte
	if idx >= 0x80000000 {
		data = append(append([]byte{0}, h32(n.k)...), u32(idx)...)
	} else {
		data = append(append([]byte{}, n.pub...), u32(idx)...)
	}
	I := hm(n.chain, data)
	k := new(big.Int).Add(new(big.Int).SetBytes(I[:32]), n.k)
	k.Mod(k, N)
	return node{k, ser(mul(k, G)), I[32:]}
}

type bipCase struct {
	name                       string
	parentPub, parentChain     string
	index                      uint32
	childPub, childChain       string
}

// Published BIP-32 test vectors (pub key and chain code of each node), from the BIP text.
type pubVec struct{ pub, chain string }

var vec1 = []pubVec{
	{"0339a36013301597daef41fbe593a02cc513d0b55527ec2df1050e2e8ff49c85c2", "873dff81c02f525623fd1fe5167eac3a55a049de3d314bb42ee227ffed37d508"},
	{"035a784662a4a20a65bf6aab9ae98a6c068a81c52e4b032c0fb5400c706cfccc56", "47fdacbd0f1097043b78c63c20c34ef4ed9a111d980047ad16282c7ae6236141"},
	{"03501e454bf00751f24b1b489aa925215d66af2234e3891c3b21a52bedb3cd711c", "2a7857631386ba23dacac34180dd1983734e444fdbf774041578e9b6adb37c19"},
	{"0357bfe1e341d01c69fe5654309956cbea516822fba8a601743a012a7896ee8dc2", "04466b9cc8e161e966409ca52986c584f07e9dc81f735db683c3ff6ec7b1503f"},
	{"02e8445082a72f29b75ca48748a914df60622a609cacfce8ed0e35804560741d29", "cfb71883f01676f587d023cc53a35bc7f88f724b1f8c2892ac1275ac822a3edd"},
	{"022a471424da5e657499d1ff51cb43c47481a03b1e77f951fe64cec9f5a48f7011", "c783e67b921d2beb8f6b389cc646d7263b4145701dadd2161548a8b078e65e9e"},
}
var path1 = []uint32{0x80000000, 1, 0x80000002, 2, 1000000000}

var vec2 = []pubVec{
	{"03cbcaa9c98c877a26977d00825c956a238e8dddfbd322cce4f74b0b5bd6ace4a7", "60499f801b896d83179a4374aeb7822aaeaceaa0db1f85ee3e904c4defbd9689"},
	{"02fc9e5af0ac8d9b3cecfe2a888e2117ba3d089d8585886c9c826b6b22a98d12ea", "f0909affaa7ee7abe5dd4e100598d4dc53cd709d5a5c2cac40e7412f232f7c9c"},
	{"03c01e7425647bdefa82b12d9bad5e3e6865bee0502694b94ca58b666abc0a5c3b", "be17a268474a6bb9c61e1d720cf6215e2a88c5406c4aee7b38547f585c9a37d9"},
	{"03a7d1d856deb74c508e05031f9895dab54626251b3806e16b4bd12e781a7df5b9", "f366f48f1ea9f2d1d3fe958c95ca84ea18e4c4ddb9366c336c927eb246fb38cb"},
	{"02d2b36900396c9282fa14628566582f206a5dd0bcc8d5e892611806cafb0301f0", "637807030d55d01f9a0cb3a7839515d796bd07706386a6eddf06cc29a65a0e29"},
	{"024d902e1a2fc7a8755ab5b694c575fce742c48d9ff192e63df5193e4c7afe1f9c", "9452b549be8cea3ecb7a84bec10dcfd94afe4d129ebfd3b3cb58eedf394ed271"},
}
var path2 = []uint32{0, 0x80000000 + 2147483647, 1, 0x80000000 + 2147483646, 2}

func bipVectors(label string, seed []byte, path []uint32, pub []pubVec) []bipCase {
	n := master(seed)
	check(hx(n.pub) == pub[0].pub && hx(n.chain) == pub[0].chain, label+" master")
	var cases []bipCase
	for i, idx := range path {
		c := child(n, idx)
		check(hx(c.pub) == pub[i+1].pub && hx(c.chain) == pub[i+1].chain, fmt.Sprintf("%s step %d vs published", label, i))
		if idx < 0x80000000 { // public derivation case: parent pub/chain -> child pub/chain
			cases = append(cases, bipCase{fmt.Sprintf("%s step %d", label, i+1), hx(n.pub), hx(n.chain), idx, hx(c.pub), hx(c.chain)})
		}
		n = c
	}
	return cases
}

// ---- Lamport reference (format documented in gno/p/lamport/README.md) ----

func sha(b []byte) []byte { s := sha256.Sum256(b); return s[:] }
func kec(b []byte) []byte { h := sha3.NewLegacyKeccak256(); h.Write(b); return h.Sum(nil) }
func lelem(x []byte) []byte { return kec(sha(x)) }
func lsk(seed []byte, leaf, j int) []byte {
	return sha(append(append(append([]byte("coalmine/lamport/sk"), seed...), byte(leaf)), byte(j>>8), byte(j)))
}
func lpk(seed []byte, leaf int) []byte {
	var pk []byte
	for j := 0; j < 512; j++ {
		pk = append(pk, lelem(lsk(seed, leaf, j))...)
	}
	return pk
}
func tree(h func([]byte) []byte, leaves [][]byte) [][][]byte {
	levels := [][][]byte{leaves}
	for len(leaves) > 1 {
		next := make([][]byte, len(leaves)/2)
		for i := range next {
			next[i] = h(append(append([]byte{1}, leaves[2*i]...), leaves[2*i+1]...))
		}
		levels = append(levels, next)
		leaves = next
	}
	return levels
}

func genLamport() {
	seed := sha([]byte("coalmine-test-lamport-seed"))
	var ls, lk [][]byte
	var pks [][]byte
	for i := 0; i < 64; i++ {
		pk := lpk(seed, i)
		pks = append(pks, pk)
		ls = append(ls, sha(append([]byte{0}, pk...)))
		lk = append(lk, kec(append([]byte{0}, pk...)))
	}
	ts, tk := tree(sha, ls), tree(kec, lk)
	rootS, rootK := ts[len(ts)-1][0], tk[len(tk)-1][0]
	leaf := 37
	msg := "coalmine lamport test message"
	d := kec(sha([]byte(msg)))
	var sig, other, pathS, pathK []byte
	for i := 0; i < 256; i++ {
		b := int(d[i/8]>>(7-uint(i%8))) & 1
		sig = append(sig, lsk(seed, leaf, 2*i+b)...)
		other = append(other, lelem(lsk(seed, leaf, 2*i+1-b))...)
	}
	pos := leaf
	for l := 0; l < 6; l++ {
		pathS = append(pathS, ts[l][pos^1]...)
		pathK = append(pathK, tk[l][pos^1]...)
		pos >>= 1
	}
	var sb strings.Builder
	sb.WriteString("package lamport\n\n// Generated by tools/gen (Go reference signer). Throwaway test seed sha256(\"coalmine-test-lamport-seed\").\n\n")
	fmt.Fprintf(&sb, "const lvMsg = %q\nconst lvLeaf = %d\n", msg, leaf)
	fmt.Fprintf(&sb, "const lvRootSha = %q\nconst lvRootKec = %q\n", hx(rootS), hx(rootK))
	fmt.Fprintf(&sb, "const lvSig = %q\nconst lvOther = %q\nconst lvPathSha = %q\nconst lvPathKec = %q\n", hx(sig), hx(other), hx(pathS), hx(pathK))
	must(os.WriteFile(outLamport+"vectors_test.gno", []byte(sb.String()), 0644))
	fmt.Printf("lamport vector: leaf %d rootSha %s rootKec %s\n", leaf, hx(rootS), hx(rootK))
}

func main() {
	var sb strings.Builder
	sb.WriteString("package bip32proof\n\n// Generated by tools/gen. PUBLIC BIP-39 test mnemonic (abandon ... about), published BIP-32 vectors,\n// Go-stdlib SHA-512/HMAC, and throwaway deterministic ECDSA keys. Nothing here is a secret.\n\n")

	// ---- mnemonic vectors ----
	m := "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"
	seed := bip39.NewSeed(m, "")
	s, c := hd.ComputeMastersFromSeed(seed)
	coin := node{k: new(big.Int).SetBytes(s[:]), chain: c[:]}
	for _, idx := range []uint32{0x8000002c, 0x80000076} {
		coin = child(coin, idx)
	}
	kk, err := hd.DerivePrivateKeyForPath(s, c, "44'/118'")
	must(err)
	check(hx(kk[:]) == hx(h32(coin.k)), "coin-level priv vs gno hd")
	fmt.Fprintf(&sb, "const kCoinHex = %q\nconst cCoinHex = %q\n", hx(h32(coin.k)), hx(coin.chain))

	type addrCase struct{ acct, idx uint32 }
	var addrs []string
	for _, a := range []uint32{0, 1, 7} {
		acct := child(coin, 0x80000000+a)
		pk, err := hd.DerivePrivateKeyForPath(s, c, fmt.Sprintf("44'/118'/%d'", a))
		must(err)
		check(hx(pk[:]) == hx(h32(acct.k)), "account priv vs gno hd")
		fmt.Fprintf(&sb, "const acct%dPub = %q\nconst acct%dChain = %q\n", a, hx(acct.pub), a, hx(acct.chain))
		ext := child(acct, 0)
		idxs := []uint32{0, 1, 2, 5, 100}
		if a != 0 {
			idxs = []uint32{0, 3}
		}
		for _, i := range idxs {
			leaf := child(ext, i)
			k, err := hd.DerivePrivateKeyForPath(s, c, fmt.Sprintf("44'/118'/%d'/0/%d", a, i))
			must(err)
			sk := secp256k1.PrivKeySecp256k1(k)
			p := sk.PubKey().(secp256k1.PubKeySecp256k1)
			check(hx(p[:]) == hx(leaf.pub), "leaf pub vs gno hd")
			addr := p.Address().String()
			addrs = append(addrs, fmt.Sprintf("\t{%d, %d, %q, %q},", a, i, hx(p[:]), addr))
			fmt.Printf("acct %d idx %d addr %s\n", a, i, addr)
		}
	}
	// gnokey-confirmed literals (probe5: `gnokey add --recover`, public test mnemonic, index 0/1)
	check(strings.Contains(strings.Join(addrs, "\n"), "g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773"), "gnokey addr0")
	check(strings.Contains(strings.Join(addrs, "\n"), "g1jrkmdcwgq94uaamx6zax2luewlhf7u4k0y6jhx"), "gnokey addr1")
	sb.WriteString("\ntype addrVec struct {\n\tacct, idx uint32\n\tpub, addr string\n}\n\nvar addrVecs = []addrVec{\n" + strings.Join(addrs, "\n") + "\n}\n\n")

	// ---- BIP-32 published vectors (public derivation steps) ----
	cases := append(bipVectors("vec1", unhex("000102030405060708090a0b0c0d0e0f"), path1, vec1),
		bipVectors("vec2", unhex("fffcf9f6f3f0edeae7e4e1dedbd8d5d2cfccc9c6c3c0bdbab7b4b1aeaba8a5a29f9c999693908d8a8784817e7b7875726f6c696663605d5a5754514e4b484542"), path2, vec2)...)
	sb.WriteString("type bipVec struct {\n\tname, parentPub, parentChain string\n\tindex                         uint32\n\tchildPub, childChain          string\n}\n\nvar bipVecs = []bipVec{\n")
	for _, bc := range cases {
		fmt.Fprintf(&sb, "\t{%q, %q, %q, %d, %q, %q},\n", bc.name, bc.parentPub, bc.parentChain, bc.index, bc.childPub, bc.childChain)
	}
	sb.WriteString("}\n\n")

	// ---- SHA-512 ----
	check(hx(func() []byte { d := sha512.Sum512([]byte("abc")); return d[:] }())[:32] == "ddaf35a193617abacc417349ae204131", "NIST abc")
	nist2 := "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu"
	d2 := sha512.Sum512([]byte(nist2))
	check(hx(d2[:])[:32] == "8e959b75dae313da8cf4f72814fc143f", "NIST 896-bit")
	sb.WriteString("type shaVec struct {\n\tdesc, msg, want string // msg: hex\n}\n\nvar shaVecs = []shaVec{\n")
	emitSha := func(desc string, msg []byte) {
		d := sha512.Sum512(msg)
		fmt.Fprintf(&sb, "\t{%q, %q, %q},\n", desc, hx(msg), hx(d[:]))
	}
	emitSha("NIST empty", nil)
	emitSha("NIST abc", []byte("abc"))
	emitSha("NIST 896-bit", []byte(nist2))
	for _, n := range []int{1, 111, 112, 113, 127, 128, 129, 239, 240, 256, 1000} {
		msg := make([]byte, n)
		for i := range msg {
			msg[i] = byte(i*7 + 3)
		}
		emitSha(fmt.Sprintf("pattern len %d", n), msg)
	}
	sb.WriteString("}\n\n")

	// ---- HMAC-SHA512, RFC 4231 test cases 1,2,3,4,6,7 (inputs from the RFC) ----
	rep := func(b byte, n int) []byte { return []byte(strings.Repeat(string([]byte{b}), n)) }
	k4 := make([]byte, 25)
	for i := range k4 {
		k4[i] = byte(i + 1)
	}
	type hc struct {
		name      string
		key, data []byte
	}
	hcs := []hc{
		{"RFC4231 case 1", rep(0x0b, 20), []byte("Hi There")},
		{"RFC4231 case 2", []byte("Jefe"), []byte("what do ya want for nothing?")},
		{"RFC4231 case 3", rep(0xaa, 20), rep(0xdd, 50)},
		{"RFC4231 case 4", k4, rep(0xcd, 50)},
		{"RFC4231 case 6", rep(0xaa, 131), []byte("Test Using Larger Than Block-Size Key - Hash Key First")},
		{"RFC4231 case 7", rep(0xaa, 131), []byte("This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.")},
	}
	check(hx(hm(hcs[0].key, hcs[0].data))[:32] == "87aa7cdea5ef619d4ff0b4241a1d6cb0", "RFC4231 case 1")
	check(hx(hm(hcs[1].key, hcs[1].data))[:32] == "164b7a7bfcf819e2e395fbe73b56e0a3", "RFC4231 case 2")
	check(hx(hm(hcs[4].key, hcs[4].data))[:32] == "80b24263c7c1a3ebb71493c1dd7be8b4", "RFC4231 case 6")
	check(hx(hm(hcs[5].key, hcs[5].data))[:32] == "e37b6a775dc87dbaa4dfa9f96e5e3ffd", "RFC4231 case 7")
	sb.WriteString("type hmacVec struct {\n\tname, key, data, want string // hex\n}\n\nvar hmacVecs = []hmacVec{\n")
	for _, h := range hcs {
		fmt.Fprintf(&sb, "\t{%q, %q, %q, %q},\n", h.name, hx(h.key), hx(h.data), hx(hm(h.key, h.data)))
	}
	sb.WriteString("}\n\n")

	// ---- ECDSA: gno tm2 secp256k1 Sign (sha256(msg), low-S) ----
	sb.WriteString("type ecVec struct {\n\tpub, hash, sig, sigHighS string // hex; sigHighS = (r, n-s)\n}\n\nvar ecVecs = []ecVec{\n")
	for i := 1; i <= 6; i++ {
		priv := secp256k1.GenPrivKeySecp256k1([]byte(fmt.Sprintf("coalmine-throwaway-ecdsa-key-%d", i)))
		msg := []byte(fmt.Sprintf("coalmine ecdsa test message %d", i))
		sig, err := priv.Sign(msg)
		must(err)
		pub := priv.PubKey().(secp256k1.PubKeySecp256k1)
		check(pub.VerifyBytes(msg, sig), "gno verify of own signature")
		hs := new(big.Int).Sub(N, new(big.Int).SetBytes(sig[32:]))
		hi := append(append([]byte{}, sig[:32]...), h32(hs)...)
		fmt.Fprintf(&sb, "\t{%q, %q, %q, %q},\n", hx(pub[:]), hx(sha(msg)), hx(sig), hx(hi))
	}
	sb.WriteString("}\n")
	must(os.WriteFile(outKeyproof+"vectors_test.gno", []byte(sb.String()), 0644))

	// ---- window table (signed digits, compact) ----
	// Entry 8*j+d-1 = d*2^(4j)*G for j in 0..64, d in 1..8: x||y big-endian (64 bytes),
	// each entry base64 (RawStd) = 86 chars, concatenated into ONE string constant.
	// A package-level composite literal of 960 [2]fe made enable cost ~1.48 MB of realm
	// storage; one string keeps package state tiny and decodes only the entries used.
	var wb strings.Builder
	wb.WriteString("package bip32proof\n\n// Generated by tools/gen. Signed w=4 window table of G: entry 8*j+d-1 = d*2^(4j)*G,\n// j in 0..64, d in 1..8; each entry is x||y (32+32 bytes, big-endian) as 86 chars of\n// unpadded standard base64. Decoded lazily per entry by gEntry (secp.gno).\n\nconst gTabB64 = \"")
	base := G
	for j := 0; j <= 64; j++ {
		acc := base
		for d := 1; d <= 8; d++ {
			raw := append(h32(acc.x), h32(acc.y)...)
			wb.WriteString(base64.RawStdEncoding.EncodeToString(raw))
			acc = add(acc, base)
		}
		for i := 0; i < 4; i++ {
			base = add(base, base)
		}
	}
	wb.WriteString("\"\n")
	must(os.WriteFile(outKeyproof+"wtable.gno", []byte(wb.String()), 0644))

	genLamport()
	fmt.Println("ok")
}
