package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/gnolang/gno/tm2/pkg/crypto/bip39"
	"github.com/gnolang/gno/tm2/pkg/crypto/hd"
	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
)

var curveN, _ = new(big.Int).SetString("FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141", 16)

const hardenedBit = 0x80000000

// node is a BIP-32 private extended key (key + chain code).
type node struct{ k, c [32]byte }

func hmac512(key, data []byte) []byte {
	m := hmac.New(sha512.New, key)
	m.Write(data)
	return m.Sum(nil)
}

func be32(i uint32) []byte { b := make([]byte, 4); binary.BigEndian.PutUint32(b, i); return b }

func pubOf(k [32]byte) []byte {
	var pk secp256k1.PrivKeySecp256k1
	copy(pk[:], k[:])
	p := pk.PubKey().(secp256k1.PubKeySecp256k1)
	return p[:]
}

func addrOf(pub []byte) string {
	var p secp256k1.PubKeySecp256k1
	copy(p[:], pub)
	return p.Address().String()
}

// ckd is BIP-32 CKDpriv.
func (n node) ckd(idx uint32) (node, error) {
	var data []byte
	if idx&hardenedBit != 0 {
		data = append(append([]byte{0}, n.k[:]...), be32(idx)...)
	} else {
		data = append(append([]byte{}, pubOf(n.k)...), be32(idx)...)
	}
	I := hmac512(n.c[:], data)
	il := new(big.Int).SetBytes(I[:32])
	if il.Cmp(curveN) >= 0 {
		return node{}, errors.New("invalid child (IL >= n), try another index")
	}
	nk := il.Add(il, new(big.Int).SetBytes(n.k[:]))
	nk.Mod(nk, curveN)
	if nk.Sign() == 0 {
		return node{}, errors.New("invalid child (zero key), try another index")
	}
	var out node
	nk.FillBytes(out.k[:])
	copy(out.c[:], I[32:])
	return out, nil
}

func (n node) path(idx ...uint32) (node, error) {
	var err error
	for _, i := range idx {
		if n, err = n.ckd(i); err != nil {
			return node{}, err
		}
	}
	return n, nil
}

func normalizeMnemonic(s string) string { return strings.Join(strings.Fields(s), " ") }

func masterFromMnemonic(mn string) (node, error) {
	mn = normalizeMnemonic(mn)
	if !bip39.IsMnemonicValid(mn) {
		return node{}, errors.New("not a valid BIP-39 mnemonic (checksum or word list)")
	}
	s, c := hd.ComputeMastersFromSeed(bip39.NewSeed(mn, ""))
	return node{s, c}, nil
}

// Keys is everything derived for one (account, index) of one mnemonic.
type Keys struct {
	Account, Index uint32
	Coin           node // m/44'/118' (shared with Cosmos: the "ancestor")
	AcctNode       node // m/44'/118'/account'
	Leaf           node // m/44'/118'/account'/0/index
	Addr           string
	PubLeaf        []byte // 33
	XPub, XChain   []byte // account-level xpub
	lamportSeed    [32]byte
}

func derive(mn string, account, index uint32) (*Keys, error) {
	if account >= hardenedBit || index >= hardenedBit {
		return nil, errors.New("account and index must be < 2^31")
	}
	m, err := masterFromMnemonic(mn)
	if err != nil {
		return nil, err
	}
	k := &Keys{Account: account, Index: index}
	if k.Coin, err = m.path(44|hardenedBit, 118|hardenedBit); err != nil {
		return nil, err
	}
	if k.AcctNode, err = k.Coin.path(account | hardenedBit); err != nil {
		return nil, err
	}
	if k.Leaf, err = k.AcctNode.path(0, index); err != nil {
		return nil, err
	}
	k.PubLeaf = pubOf(k.Leaf.k)
	k.Addr = addrOf(k.PubLeaf)
	k.XPub = pubOf(k.AcctNode.k)
	k.XChain = append([]byte{}, k.AcctNode.c[:]...)

	// Cross-check against gno's own hd (what gnokey uses).
	ref, err := hd.DerivePrivateKeyForPath(m.k, m.c, fmt.Sprintf("44'/118'/%d'/0/%d", account, index))
	if err != nil || ref != k.Leaf.k {
		return nil, errors.New("internal error: derivation disagrees with gno hd")
	}

	// Lamport seed: separate fully hardened branch m/7919'/account'/index' (not reachable from any
	// xpub or from the coin-level ancestor key), then domain-separated hash.
	ln, err := m.path(7919|hardenedBit, account|hardenedBit, index|hardenedBit)
	if err != nil {
		return nil, err
	}
	h := sha256.New()
	h.Write([]byte("coalmine/lamport/seed/v1"))
	h.Write(ln.k[:])
	h.Write(ln.c[:])
	copy(k.lamportSeed[:], h.Sum(nil))
	return k, nil
}

func hx(b []byte) string { return hex.EncodeToString(b) }

func sha(b ...[]byte) []byte {
	h := sha256.New()
	for _, x := range b {
		h.Write(x)
	}
	return h.Sum(nil)
}
