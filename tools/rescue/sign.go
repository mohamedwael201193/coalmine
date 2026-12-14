package main

import (
	"errors"

	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
)

// signRaw signs sha256(msg) with a raw secp256k1 key: 64-byte r||s (tm2 PrivKey.Sign).
func signRaw(k [32]byte, msg []byte) ([]byte, error) {
	var pk secp256k1.PrivKeySecp256k1
	copy(pk[:], k[:])
	sig, err := pk.Sign(msg)
	if err != nil {
		return nil, err
	}
	if len(sig) != 64 {
		return nil, errors.New("unexpected signature length")
	}
	return sig, nil
}
