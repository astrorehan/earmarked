package localqa

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gnolang/gno/gno.land/pkg/gnoland"
	"github.com/gnolang/gno/gno.land/pkg/integration"
	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	gno "github.com/gnolang/gno/gnovm/pkg/gnolang"
	"github.com/gnolang/gno/gnovm/pkg/gnomod"
	"github.com/gnolang/gno/gnovm/stdlibs/chain"
	"github.com/gnolang/gno/tm2/pkg/amino"
	abci "github.com/gnolang/gno/tm2/pkg/bft/abci/types"
	bft "github.com/gnolang/gno/tm2/pkg/bft/types"
	"github.com/gnolang/gno/tm2/pkg/crypto"
	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
	"github.com/gnolang/gno/tm2/pkg/db/memdb"
	"github.com/gnolang/gno/tm2/pkg/std"
	"github.com/stretchr/testify/require"
)

const (
	chainID              = "tendermint_test" // PkgsLoader signs genesis packages for this chain ID.
	ugnot                = "ugnot"
	otherAsset           = "uother"
	initialWalletBalance = 500_000_000
	gasWanted            = 120_000_000
	gasFee               = 150_000
	reimbursementLane    = "reimbursements"
)

var localActors = []string{"deployer", "sponsor-a", "sponsor-b", "clerk", "finance", "payee-a", "payee-b", "observer", "donor-a", "donor-b"}

type localChain struct {
	t                        *testing.T
	app                      abci.Application
	keys                     map[string]crypto.PrivKey
	height                   int64
	treasury, reimbursements string
}

func newLocalChain(t *testing.T, gnoRoot, repoRoot string) *localChain {
	t.Helper()
	fixture := &localChain{t: t, keys: make(map[string]crypto.PrivKey)}
	state := gnoland.DefaultGenState()
	for _, actor := range localActors {
		// Public, deterministic keys for the local chain only.
		fixture.keys[actor] = secp256k1.GenPrivKeySecp256k1([]byte("shared-budget-local-qa/" + actor))
		state.Balances = append(state.Balances, gnoland.Balance{
			Address: fixture.address(actor),
			Amount:  std.NewCoins(std.NewCoin(ugnot, initialWalletBalance), std.NewCoin(otherAsset, initialWalletBalance)),
		})
	}

	loader := integration.NewPkgsLoader()
	for _, name := range []string{"budget", "treasury", "reimbursements"} {
		require.NoError(t, loader.LoadAllPackagesFromDir(filepath.Join(repoRoot, "contracts", name)))
	}
	examples := filepath.Join(gnoRoot, "examples")
	for _, dependency := range []string{
		"gno.land/p/nt/svg/v0", "gno.land/p/nt/avl/v0", "gno.land/p/nt/grc20/v0",
		"gno.land/p/nt/mdalert/v0", "gno.land/p/nt/ufmt/v0", "gno.land/p/moul/txlink/v0", "gno.land/r/sys/users",
		"gno.land/r/nt/grc20reg/v0",
	} {
		dir := integration.ResolveExamplePath(examples, dependency)
		require.NoError(t, loader.LoadPackage(examples, dir, ""))
	}
	var err error
	state.Txs, err = loader.GenerateTxs(fixture.keys["deployer"], std.NewFee(gasWanted, std.NewCoin(ugnot, gasFee)), nil)
	require.NoError(t, err)
	for _, entry := range state.Txs {
		mpkg := entry.Tx.Msgs[0].(vm.MsgAddPackage).Package
		// Measure the same source bytes with LF and CRLF checkouts.
		for _, file := range mpkg.Files {
			file.Body = strings.ReplaceAll(file.Body, "\r\n", "\n")
		}
	}
	require.NoError(t, gnoland.SignGenesisTxs(state.Txs, fixture.keys["deployer"], chainID))
	fixture.treasury = contractPath(t, repoRoot, "treasury")
	fixture.reimbursements = contractPath(t, repoRoot, "reimbursements")
	options := gnoland.TestAppOptions(memdb.NewMemDB())
	options.SkipGenesisSigVerification = false
	fixture.app, err = gnoland.NewAppWithOptions(options)
	require.NoError(t, err)
	init := fixture.app.InitChain(abci.RequestInitChain{
		ChainID: chainID, AppState: state,
		ConsensusParams: &abci.ConsensusParams{Block: &abci.BlockParams{MaxGas: 30_000_000_000}},
	})
	require.True(t, init.IsOK(), "%s", init.Log)
	fixture.advanceTo(1)
	return fixture
}

func contractPath(t *testing.T, repoRoot, name string) string {
	t.Helper()
	module, err := gnomod.ParseDir(filepath.Join(repoRoot, "contracts", name))
	require.NoError(t, err)
	return module.Module
}

func (c *localChain) address(actor string) crypto.Address {
	return c.keys[actor].PubKey().Address()
}

func (c *localChain) advanceTo(height int64) {
	c.t.Helper()
	require.GreaterOrEqual(c.t, height, c.height)
	for c.height < height {
		c.block(nil)
	}
}

func (c *localChain) block(rawTx []byte) abci.ResponseDeliverTx {
	c.height++
	begin := c.app.BeginBlock(abci.RequestBeginBlock{
		Header: &bft.Header{ChainID: chainID, Height: c.height, Time: time.Unix(c.height, 0).UTC()},
	})
	require.True(c.t, begin.IsOK(), "%s", begin.Log)
	var result abci.ResponseDeliverTx
	if rawTx != nil {
		result = c.app.DeliverTx(abci.RequestDeliverTx{Tx: rawTx})
	}
	end := c.app.EndBlock(abci.RequestEndBlock{Height: c.height})
	require.True(c.t, end.IsOK(), "%s", end.Log)
	commit := c.app.Commit()
	require.True(c.t, commit.IsOK(), "%s", commit.Log)
	return result
}

type delivered struct {
	abci.ResponseDeliverTx
	txBytes int
}

func (c *localChain) deliver(actor string, messages ...std.Msg) delivered {
	c.t.Helper()
	key := c.keys[actor]
	var account gnoland.GnoAccount
	data := c.query("auth/accounts/"+c.address(actor).String(), "")
	require.NoError(c.t, amino.UnmarshalJSON(data, &account))
	tx := std.Tx{Msgs: messages, Fee: std.NewFee(gasWanted, std.NewCoin(ugnot, gasFee))}
	signBytes, err := tx.GetSignBytes(chainID, account.BaseAccount.GetAccountNumber(), account.BaseAccount.GetSequence())
	require.NoError(c.t, err)
	signature, err := key.Sign(signBytes)
	require.NoError(c.t, err)
	tx.Signatures = []std.Signature{{PubKey: key.PubKey(), Signature: signature}}
	rawTx := amino.MustMarshal(tx)
	return delivered{c.block(rawTx), len(rawTx)}
}

func (c *localChain) call(actor, pkg, method string, send std.Coins, args ...string) vm.MsgCall {
	return vm.NewMsgCall(c.address(actor), send, pkg, method, args)
}

func (c *localChain) query(path, data string) []byte {
	c.t.Helper()
	result := c.app.Query(abci.RequestQuery{Path: path, Data: []byte(data)})
	require.True(c.t, result.IsOK(), "%s %s\n%s", path, data, result.Log)
	return result.Data
}

func (c *localChain) values(path, expression string) []gno.TypedValue {
	c.t.Helper()
	var response struct{ Results json.RawMessage }
	data := c.query("vm/qeval_json", path+"."+expression)
	require.NoError(c.t, json.Unmarshal(data, &response), "%s", data)
	var values []gno.TypedValue
	require.NoError(c.t, amino.UnmarshalJSON(response.Results, &values), "%s", data)
	return values
}

func (c *localChain) balance(address crypto.Address) std.Coins {
	c.t.Helper()
	data := c.query("bank/balances/"+address.String(), "")
	var coins std.Coins
	require.NoError(c.t, amino.UnmarshalJSON(data, &coins))
	return coins
}

type storageChanges struct {
	addedBytes, releasedBytes int64
	locked, unlocked          int64
}

func (c *localChain) storageChanges(result delivered) storageChanges {
	c.t.Helper()
	var changes storageChanges
	for _, event := range result.Events {
		switch event := event.(type) {
		case chain.StorageDepositEvent:
			require.Equal(c.t, ugnot, event.FeeDelta.Denom)
			require.Positive(c.t, event.BytesDelta)
			changes.addedBytes += event.BytesDelta
			changes.locked += event.FeeDelta.Amount
		case chain.StorageUnlockEvent:
			require.Equal(c.t, ugnot, event.FeeRefund.Denom)
			require.False(c.t, event.RefundWithheld)
			require.Negative(c.t, event.BytesDelta)
			changes.releasedBytes -= event.BytesDelta
			changes.unlocked += event.FeeRefund.Amount
		}
	}
	return changes
}

func coins(asset string, amount int64) std.Coins {
	return std.NewCoins(std.NewCoin(asset, amount))
}

func number(value int64) string {
	return fmt.Sprint(value)
}
