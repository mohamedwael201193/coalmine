package main

// Coalmine v4 one-time signatures: two independent trees of 64 Lamport keys, one that uses SHA-256
// only (digest, elements, leaves, nodes) and one that uses Keccak-256 only. This file is written from
// gno/SPEC_V4.md and gno/p/lamport2 and shares no code with the Gno side: it is the second
// implementation that the Gno tests are checked against (see vectors.go).
//
// Keys come from the 64-byte BIP-39 seed of the 24 RECOVERY WORDS (not the wallet seed phrase):
//
//	secret(tree, leaf, el) = HMAC-SHA512(seed, "coalmine/v4/<sha256|keccak256>/<leaf>/<el>")[:32]
//	element(tree, leaf, el) = H(secret)           el = 2*bit + value, 0..511
//	pk(leaf)               = 0x00 || element(0) || ... || element(511)
//	leaf node              = H(pk)
//	inner node             = H(0x01 || left || right)
//
// A signature of message m by leaf L reveals, for every bit i of d = H(m) (MSB first), secret(2i+d_i),
// the element of the other value, and the six Merkle siblings. Proof bytes: SHA-256 tree part, then
// Keccak-256 tree part, each sig(256x32) | other(256x32) | path(6x32): 33,152 bytes.

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/sha512"
	"errors"
	"strconv"
	"strings"

	"github.com/gnolang/gno/tm2/pkg/crypto/bip39"
	"golang.org/x/crypto/sha3"
)

const (
	lLeaves   = 64
	lDepth    = 6
	lBits     = 256
	lHash     = 32
	lSigLen   = lBits * lHash
	lPathLen  = lDepth * lHash
	lTreeLen  = lSigLen + lSigLen + lPathLen
	lProofLen = 2 * lTreeLen
	maxPayload = 1024
)

func shaH(b []byte) []byte { s := sha256.Sum256(b); return s[:] }

func kecH(b []byte) []byte {
	h := sha3.NewLegacyKeccak256()
	h.Write(b)
	return h.Sum(nil)
}

func hashOf(kec bool) func([]byte) []byte {
	if kec {
		return kecH
	}
	return shaH
}

func treeName(kec bool) string {
	if kec {
		return "keccak256"
	}
	return "sha256"
}

func normalizeMnemonic(s string) string { return strings.Join(strings.Fields(s), " ") }

// recoverySeed validates 24 recovery words and returns their 64-byte BIP-39 seed (empty passphrase).
func recoverySeed(words string) ([]byte, error) {
	words = normalizeMnemonic(words)
	if n := len(strings.Fields(words)); n != 24 {
		return nil, errors.New("recovery words must be exactly 24 words (got " + strconv.Itoa(n) + ")")
	}
	if !bip39.IsMnemonicValid(words) {
		return nil, errors.New("not a valid BIP-39 phrase (a word is not in the list)")
	}
	// IsMnemonicValid does not check the checksum. A single mistyped word that is still a real word would
	// silently give other keys, so the checksum is mandatory here.
	if _, err := bip39.MnemonicToByteArray(words); err != nil {
		return nil, errors.New("the checksum of the 24 words does not match: a word is wrong or in the wrong place")
	}
	return bip39.NewSeed(words, ""), nil
}

// newRecoveryWords makes 24 fresh random words.
func newRecoveryWords() (string, error) {
	e := make([]byte, 32)
	if _, err := rand.Read(e); err != nil {
		return "", err
	}
	return bip39.NewMnemonic(e)
}

// secret derives one 32-byte secret.
func secret(seed []byte, kec bool, leaf, el int) []byte {
	m := hmac.New(sha512.New, seed)
	m.Write([]byte("coalmine/v4/" + treeName(kec) + "/" + strconv.Itoa(leaf) + "/" + strconv.Itoa(el)))
	return m.Sum(nil)[:32]
}

// ltree holds every level of one Merkle tree (levels[0] = the 64 leaf nodes).
type ltree struct {
	kec    bool
	levels [][][]byte
}

func (t *ltree) root() []byte { return t.levels[len(t.levels)-1][0] }

func leafPK(seed []byte, kec bool, leaf int) []byte {
	h := hashOf(kec)
	pk := make([]byte, 0, 1+512*lHash)
	pk = append(pk, 0)
	for el := 0; el < 512; el++ {
		pk = append(pk, h(secret(seed, kec, leaf, el))...)
	}
	return pk
}

func buildTree(seed []byte, kec bool) *ltree {
	h := hashOf(kec)
	t := &ltree{kec: kec}
	level := make([][]byte, lLeaves)
	for i := range level {
		level[i] = h(leafPK(seed, kec, i))
	}
	t.levels = append(t.levels, level)
	for len(level) > 1 {
		next := make([][]byte, len(level)/2)
		for i := range next {
			next[i] = h(append(append([]byte{1}, level[2*i]...), level[2*i+1]...))
		}
		t.levels = append(t.levels, next)
		level = next
	}
	return t
}

// Lamport holds both trees of one recovery seed.
type Lamport struct {
	seed    []byte
	sha     *ltree
	kec     *ltree
	RootSha []byte
	RootKec []byte
}

func newLamport(seed []byte) (*Lamport, error) {
	if len(seed) != 64 {
		return nil, errors.New("the recovery seed must be 64 bytes")
	}
	l := &Lamport{seed: append([]byte(nil), seed...)}
	l.sha, l.kec = buildTree(seed, false), buildTree(seed, true)
	l.RootSha, l.RootKec = l.sha.root(), l.kec.root()
	return l, nil
}

func digestBit(d []byte, i int) int { return int(d[i/8]>>(7-uint(i%8))) & 1 }

func (l *Lamport) signTree(kec bool, leaf int, msg []byte) []byte {
	h := hashOf(kec)
	t := l.sha
	if kec {
		t = l.kec
	}
	d := h(msg)
	var sig, other, path []byte
	for i := 0; i < lBits; i++ {
		b := digestBit(d, i)
		sig = append(sig, secret(l.seed, kec, leaf, 2*i+b)...)
		other = append(other, h(secret(l.seed, kec, leaf, 2*i+1-b))...)
	}
	pos := leaf
	for lv := 0; lv < lDepth; lv++ {
		path = append(path, t.levels[lv][pos^1]...)
		pos >>= 1
	}
	out := append(append(sig, other...), path...)
	return out
}

// Sign signs msg with one-time leaf and returns the 33,152 proof bytes. The caller must never sign two
// messages with one leaf.
func (l *Lamport) Sign(leaf int, msg []byte) ([]byte, error) {
	if leaf < 0 || leaf >= lLeaves {
		return nil, errors.New("leaf must be 0..63")
	}
	return append(l.signTree(false, leaf, msg), l.signTree(true, leaf, msg)...), nil
}

func verifyTree(kec bool, msg []byte, leaf int, t, root []byte) bool {
	h := hashOf(kec)
	sig, other, path := t[:lSigLen], t[lSigLen:2*lSigLen], t[2*lSigLen:]
	d := h(msg)
	pk := make([]byte, 1+512*lHash)
	for i := 0; i < lBits; i++ {
		b := digestBit(d, i)
		copy(pk[1+(2*i+b)*lHash:], h(sig[i*lHash:(i+1)*lHash]))
		copy(pk[1+(2*i+1-b)*lHash:], other[i*lHash:(i+1)*lHash])
	}
	node := h(pk)
	pos := leaf
	for lv := 0; lv < lDepth; lv++ {
		sib := path[lv*lHash : (lv+1)*lHash]
		if pos&1 == 0 {
			node = h(append(append([]byte{1}, node...), sib...))
		} else {
			node = h(append(append([]byte{1}, sib...), node...))
		}
		pos >>= 1
	}
	return string(node) == string(root)
}

// lamportVerify is a pure-Go mirror of p/lamport2.Check: both trees must verify.
func lamportVerify(msg []byte, leaf int, proof, rootSha, rootKec []byte) bool {
	if leaf < 0 || leaf >= lLeaves || len(proof) != lProofLen || len(rootSha) != lHash || len(rootKec) != lHash {
		return false
	}
	return verifyTree(false, msg, leaf, proof[:lTreeLen], rootSha) && verifyTree(true, msg, leaf, proof[lTreeLen:], rootKec)
}

// authMessage mirrors sealcore.AuthMessage: the text whose per-tree digest a leaf signs.
func authMessage(chainID, registry, consumer, addr, rootShaHex, rootKecHex string, epoch, leaf int, payload string) string {
	return "coalseal:authorize:v4:" + chainID + ":" + registry + ":" + consumer + ":" + addr + ":" + rootShaHex + ":" + rootKecHex + ":" +
		strconv.Itoa(epoch) + ":" + strconv.Itoa(leaf) + ":" + payload
}

// rotatePayload mirrors sealcore.RotatePayload.
func rotatePayload(newShaHex, newKecHex string) string { return "rotate:" + newShaHex + ":" + newKecHex }

// commitHashXpub = sha256("coalseal:commit:v4:xpub:" || addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(xpub33 || xchain32)).
func commitHashXpub(addr string, rootSha, rootKec, salt, xpub, xchain []byte) []byte {
	digest := sha(xpub, xchain)
	return sha([]byte("coalseal:commit:v4:xpub:"), []byte(addr), rootSha, rootKec, salt, digest)
}

// commitHashAncestor = sha256("coalseal:commit:v4:ancestor:" || addr_ascii || rootSha32 || rootKec32 || salt32 || k32 || c32 || be32(account) || be32(index)).
// It binds the ancestor secret itself.
func commitHashAncestor(addr string, rootSha, rootKec, salt, k, c []byte, account, index uint32) []byte {
	return sha([]byte("coalseal:commit:v4:ancestor:"), []byte(addr), rootSha, rootKec, salt, k, c, be32(account), be32(index))
}

// rotateLeaf is the one-time leaf reserved for Rotate; authorize and spend refuse it.
const rotateLeaf = lLeaves - 1

func spendPayload(to string, amount int64) string { return "spend:" + to + ":" + strconv.FormatInt(amount, 10) }

func withdrawPayload(to string, amount int64) string {
	return "withdraw:" + to + ":" + strconv.FormatInt(amount, 10)
}
