package localqa

import (
	"os"
	"path/filepath"
	"testing"

	gno "github.com/gnolang/gno/gnovm/pkg/gnolang"
	"github.com/gnolang/gno/gnovm/pkg/packages"
	"github.com/gnolang/gno/gnovm/pkg/packages/pkgdownload/examplespkgfetcher"
	gnotest "github.com/gnolang/gno/gnovm/pkg/test"
	"github.com/stretchr/testify/require"
)

func testRoots(t *testing.T) (gnoRoot, repoRoot string) {
	t.Helper()
	gnoRoot = os.Getenv("GNOROOT")
	repoRoot = os.Getenv("SHARED_BUDGET_QA_ROOT")
	require.NotEmpty(t, gnoRoot, "run via scripts/test-gno.py")
	require.NotEmpty(t, repoRoot, "run via scripts/test-gno.py")
	return gnoRoot, repoRoot
}

func TestGnoPackages(t *testing.T) {
	gnoRoot, repoRoot := testRoots(t)
	t.Chdir(filepath.Join(repoRoot, "contracts"))
	t.Setenv("GNOHOME", t.TempDir())
	pkgs, err := packages.Load(packages.LoadConfig{
		Fetcher: examplespkgfetcher.New(filepath.Join(gnoRoot, "examples")),
		Deps:    true, Test: true, GnoRoot: gnoRoot,
	}, "./...")
	require.NoError(t, err)
	options := gnotest.NewTestOptions(gnoRoot, os.Stdout, os.Stderr, pkgs)
	options.Verbose = true
	typecheckCache := make(gno.TypeCheckCache)
	for _, pkg := range pkgs {
		require.Empty(t, pkg.Errors, "%s", pkg.ImportPath)
		if len(pkg.Match) == 0 {
			continue
		}
		t.Run(pkg.ImportPath, func(t *testing.T) {
			mpkg := gno.MustReadMemPackage(pkg.Dir, pkg.ImportPath, gno.MPAnyAll)
			_, err := gno.TypeCheckMemPackage(mpkg, gno.TypeCheckOptions{
				Getter: options.TestStore, TestGetter: options.TestStore, Mode: gno.TCLatestRelaxed, Cache: typecheckCache,
			})
			require.NoError(t, err)
			require.NoError(t, gnotest.Test(mpkg, pkg.Dir, options))
		})
	}
}
