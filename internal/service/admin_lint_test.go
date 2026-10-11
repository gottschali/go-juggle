package service

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"strconv"
	"strings"
	"testing"
)

// adminMethodsWithoutRoleCheck are methods on AdminService that do not need
// to check the caller's role, with the reason. Everything else must call
// IsAdmin before it does anything.
//
// An admin action that forgets the check is reachable by any signed-in user,
// since the HTTP layer only proves there is a session: the role check lives
// here, in the service. This lint keeps that true as methods are added.
var adminMethodsWithoutRoleCheck = map[string]string{}

// TestAdminServiceMethodsCheckRole checks that every exported method on
// AdminService gates itself on IsAdmin.
func TestAdminServiceMethodsCheckRole(t *testing.T) {
	methods := adminServiceMethods(t)
	if len(methods) == 0 {
		t.Fatal("found no AdminService methods: the AST walk in this file has " +
			"probably stopped matching how they are declared")
	}
	for name, checks := range methods {
		reason, exempt := adminMethodsWithoutRoleCheck[name]
		switch {
		case !checks && !exempt:
			t.Errorf("AdminService.%s does not call IsAdmin.\n"+
				"Every admin action must check the caller's role itself; the HTTP "+
				"layer only proves a session exists. Add the check, or list the "+
				"method in adminMethodsWithoutRoleCheck with the reason why.", name)
		case checks && exempt:
			t.Errorf("AdminService.%s calls IsAdmin but is listed as exempt (%q); remove the entry.",
				name, reason)
		}
	}
}

// adminServiceMethods maps each exported AdminService method to whether its
// body calls IsAdmin.
func adminServiceMethods(t *testing.T) map[string]bool {
	t.Helper()
	fset := token.NewFileSet()
	pkgs, err := parser.ParseDir(fset, ".", func(fi fs.FileInfo) bool {
		return !strings.HasSuffix(fi.Name(), "_test.go")
	}, 0)
	if err != nil {
		t.Fatalf("parse package: %v", err)
	}
	pkg, ok := pkgs["service"]
	if !ok {
		t.Fatalf("package service not found in %v", pkgs)
	}

	methods := map[string]bool{}
	for _, file := range pkg.Files {
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Recv == nil || fn.Name == nil || !fn.Name.IsExported() {
				continue
			}
			if receiverType(fn.Recv) != "AdminService" {
				continue
			}
			methods[fn.Name.Name] = callsIsAdmin(fn.Body)
		}
	}
	return methods
}

// receiverType names the type a method is declared on, pointer or not.
func receiverType(recv *ast.FieldList) string {
	if recv == nil || len(recv.List) != 1 {
		return ""
	}
	expr := recv.List[0].Type
	if star, ok := expr.(*ast.StarExpr); ok {
		expr = star.X
	}
	id, ok := expr.(*ast.Ident)
	if !ok {
		return ""
	}
	return id.Name
}

func callsIsAdmin(body *ast.BlockStmt) bool {
	if body == nil {
		return false
	}
	found := false
	ast.Inspect(body, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		if id, ok := call.Fun.(*ast.Ident); ok && id.Name == "IsAdmin" {
			found = true
			return false
		}
		return true
	})
	return found
}

// TestAdminRoleCheckComesFirst checks that the role check is the method's
// first act, so no work (or side effect) happens before it. It compares
// source positions: IsAdmin must appear before any call to the query layer.
func TestAdminRoleCheckComesFirst(t *testing.T) {
	fset := token.NewFileSet()
	pkgs, err := parser.ParseDir(fset, ".", func(fi fs.FileInfo) bool {
		return !strings.HasSuffix(fi.Name(), "_test.go")
	}, 0)
	if err != nil {
		t.Fatalf("parse package: %v", err)
	}
	for _, file := range pkgs["service"].Files {
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Recv == nil || fn.Name == nil || !fn.Name.IsExported() {
				continue
			}
			if receiverType(fn.Recv) != "AdminService" || fn.Body == nil {
				continue
			}
			if _, exempt := adminMethodsWithoutRoleCheck[fn.Name.Name]; exempt {
				continue
			}
			guard, firstQuery := token.NoPos, token.NoPos
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok {
					return true
				}
				if id, ok := call.Fun.(*ast.Ident); ok && id.Name == "IsAdmin" && !guard.IsValid() {
					guard = call.Pos()
				}
				// s.q.Something(...) or q.Something(...): the database.
				if sel, ok := call.Fun.(*ast.SelectorExpr); ok && !firstQuery.IsValid() {
					if isQueryReceiver(sel.X) {
						firstQuery = call.Pos()
					}
				}
				return true
			})
			if firstQuery.IsValid() && (!guard.IsValid() || guard > firstQuery) {
				t.Errorf("AdminService.%s queries the database at %s before checking IsAdmin; "+
					"check the role first", fn.Name.Name,
					"line "+strconv.Itoa(fset.Position(firstQuery).Line))
			}
		}
	}
}

// isQueryReceiver reports whether an expression is the generated query
// struct, as s.q or a bare q.
func isQueryReceiver(e ast.Expr) bool {
	switch x := e.(type) {
	case *ast.Ident:
		return x.Name == "q"
	case *ast.SelectorExpr:
		return x.Sel != nil && x.Sel.Name == "q"
	}
	return false
}
