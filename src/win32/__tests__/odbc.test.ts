import {
  odbc,
  odbcManager,
  DEFAULT_SQLITE_DB_PATH,
  SQLAllocHandle,
  SQLSetEnvAttr,
  SQLConnect,
  SQLDriverConnect,
  SQLDisconnect,
  SQLExecDirect,
  SQLNumResultCols,
  SQLDescribeCol,
  SQLRowCount,
  SQLFetch,
  SQLGetData,
  SQLGetDiagRec,
  SQLFreeHandle,
} from "../odbc";
import { vfs } from "../vfs";

import {
  SQL_SUCCESS,
  SQL_ERROR,
  SQL_NO_DATA,
  SQL_HANDLE_ENV,
  SQL_HANDLE_DBC,
  SQL_HANDLE_STMT,
  SQL_ATTR_ODBC_VERSION,
  SQL_OV_ODBC3,
} from "../constants";

import type { HENV, HDBC, HSTMT } from "../types";

async function runOdbcTests() {
  console.log("Starting Win32 Supabase ODBC Tests...\n");

  // Test 1: Alloc Environment & Connection Handles
  console.log("Test 1: Environment & Connection Handle Allocation...");
  const henvRef = { handle: 0 };
  let ret = SQLAllocHandle(SQL_HANDLE_ENV, 0, henvRef);
  if (ret !== SQL_SUCCESS || henvRef.handle <= 0) {
    throw new Error(`SQLAllocHandle(ENV) failed, ret=${ret}`);
  }
  const henv = henvRef.handle as HENV;

  ret = SQLSetEnvAttr(henv, SQL_ATTR_ODBC_VERSION, SQL_OV_ODBC3);
  if (ret !== SQL_SUCCESS) {
    throw new Error("SQLSetEnvAttr failed");
  }

  const hdbcRef = { handle: 0 };
  ret = SQLAllocHandle(SQL_HANDLE_DBC, henv, hdbcRef);
  if (ret !== SQL_SUCCESS || hdbcRef.handle <= 0) {
    throw new Error(`SQLAllocHandle(DBC) failed, ret=${ret}`);
  }
  const hdbc = hdbcRef.handle as HDBC;
  console.log(`✓ Handles allocated: HENV=${henv}, HDBC=${hdbc}`);

  // Test 2: Connect to DSN
  console.log("Test 2: SQLConnect to 'Supabase_Demo'...");
  ret = SQLConnect(hdbc, "Supabase_Demo");
  if (ret !== SQL_SUCCESS) {
    throw new Error("SQLConnect to Supabase_Demo failed");
  }
  console.log("✓ Connected to Supabase_Demo DSN");

  // Test 3: Allocate Statement Handle and Execute Query
  console.log("Test 3: SQLExecDirect ('SELECT * FROM employees')...");
  const hstmtRef = { handle: 0 };
  ret = SQLAllocHandle(SQL_HANDLE_STMT, hdbc, hstmtRef);
  if (ret !== SQL_SUCCESS || hstmtRef.handle <= 0) {
    throw new Error("SQLAllocHandle(STMT) failed");
  }
  const hstmt = hstmtRef.handle as HSTMT;

  ret = await SQLExecDirect(hstmt, "SELECT * FROM employees");
  if (ret !== SQL_SUCCESS) {
    throw new Error("SQLExecDirect failed");
  }

  const colCountRef = { count: 0 };
  SQLNumResultCols(hstmt, colCountRef);
  if (colCountRef.count !== 7) {
    throw new Error(`Expected 7 columns for employees, got ${colCountRef.count}`);
  }

  const rowCountRef = { count: 0 };
  SQLRowCount(hstmt, rowCountRef);
  if (rowCountRef.count !== 6) {
    throw new Error(`Expected 6 rows for employees, got ${rowCountRef.count}`);
  }

  const col1 = SQLDescribeCol(hstmt, 1);
  if (col1.status !== SQL_SUCCESS || col1.column?.name !== "id") {
    throw new Error(`Expected column 1 to be 'id', got: ${col1.column?.name}`);
  }
  console.log(`✓ Query executed: ${colCountRef.count} columns, ${rowCountRef.count} rows`);

  // Test 4: Fetch and Navigate Cursor
  console.log("Test 4: SQLFetch & SQLGetData cursor navigation...");
  let fetchedCount = 0;
  const employeeNames: string[] = [];

  while (SQLFetch(hstmt) === SQL_SUCCESS) {
    fetchedCount++;
    const first = SQLGetData(hstmt, 2); // first_name
    const last = SQLGetData(hstmt, 3); // last_name
    employeeNames.push(`${first.value} ${last.value}`);
  }

  if (fetchedCount !== 6) {
    throw new Error(`Expected to fetch 6 rows, got ${fetchedCount}`);
  }
  if (!employeeNames.includes("John Doe") || !employeeNames.includes("Michael Scott")) {
    throw new Error(`Missing expected employee in result: ${employeeNames.join(", ")}`);
  }
  console.log(`✓ Fetched ${fetchedCount} rows: ${employeeNames.join(", ")}`);

  // Test 5: Filtered and Sorted Query (WHERE and ORDER BY)
  console.log("Test 5: Filtered Query with WHERE and ORDER BY...");
  const hstmt2Ref = { handle: 0 };
  SQLAllocHandle(SQL_HANDLE_STMT, hdbc, hstmt2Ref);
  const hstmt2 = hstmt2Ref.handle as HSTMT;

  ret = await SQLExecDirect(
    hstmt2,
    "SELECT first_name, department, salary FROM employees WHERE department = 'Engineering' ORDER BY salary DESC"
  );
  if (ret !== SQL_SUCCESS) throw new Error("Filtered query failed");

  const engRows: any[] = [];
  while (SQLFetch(hstmt2) === SQL_SUCCESS) {
    const name = SQLGetData(hstmt2, 1).value;
    const dept = SQLGetData(hstmt2, 2).value;
    const salary = SQLGetData(hstmt2, 3).value;
    engRows.push({ name, dept, salary });
  }

  if (engRows.length !== 2) {
    throw new Error(`Expected 2 Engineering employees, got ${engRows.length}`);
  }
  if (engRows[0].name !== "Jane" || engRows[0].salary !== 115000) {
    throw new Error(`Expected Jane with 115000 first, got: ${JSON.stringify(engRows[0])}`);
  }

  console.log(`✓ Filtered query returned top salary: ${engRows[0].name} ($${engRows[0].salary})`);

  // Test 6: SQLDriverConnect with connection string
  console.log("Test 6: SQLDriverConnect with connection string...");
  const hdbc2Ref = { handle: 0 };
  SQLAllocHandle(SQL_HANDLE_DBC, henv, hdbc2Ref);
  const hdbc2 = hdbc2Ref.handle as HDBC;

  ret = SQLDriverConnect(hdbc2, "DSN=Supabase_Demo;URL=https://demo.supabase.co;Key=xyz123;Schema=public;");
  if (ret !== SQL_SUCCESS) throw new Error("SQLDriverConnect failed");
  console.log("✓ SQLDriverConnect succeeded");

  // Test 7: DSN Manager persistence
  console.log("Test 7: ODBCDataSourceManager CRUD...");
  const initialDsns = odbcManager.getDsns();
  if (initialDsns.length < 2) {
    throw new Error("Expected at least 2 default DSNs");
  }

  odbcManager.setDsn({
    dsn: "Custom_Supabase_Test",
    driver: "Supabase PostgreSQL Driver",
    description: "Test Custom DSN",
    url: "https://custom.supabase.co",
    apiKey: "test-token",
    schema: "public",
  });

  const found = odbcManager.getDsn("Custom_Supabase_Test");
  if (!found || found.apiKey !== "test-token") {
    throw new Error("Custom DSN was not saved properly");
  }
  odbcManager.removeDsn("Custom_Supabase_Test");
  console.log("✓ DSN Manager CRUD verified");

  // Test 8: Real SQLite 3 WASM JOIN, GROUP BY, DDL/DML & VFS Persistence
  console.log("Test 8: Real SQLite 3 WASM JOIN, DDL/DML & VFS persistence...");
  const hstmt3Ref = { handle: 0 };
  SQLAllocHandle(SQL_HANDLE_STMT, hdbc, hstmt3Ref);
  const hstmt3 = hstmt3Ref.handle as HSTMT;

  ret = await SQLExecDirect(
    hstmt3,
    "SELECT c.company_name, COUNT(o.id) AS order_count, ROUND(SUM(o.total_amount), 2) AS total_spent " +
      "FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id ORDER BY total_spent DESC"
  );
  if (ret !== SQL_SUCCESS) {
    throw new Error(`SQLite JOIN query failed: ${SQLGetDiagRec(SQL_HANDLE_STMT, hstmt3).message}`);
  }
  if (SQLFetch(hstmt3) !== SQL_SUCCESS) throw new Error("Expected JOIN row");
  const topCompany = SQLGetData(hstmt3, 1).value;
  const topSpent = SQLGetData(hstmt3, 3).value;
  if (topCompany !== "Blondel père et fils" || topSpent !== 3597.9) {
    throw new Error(`Unexpected JOIN top customer: ${topCompany} (${topSpent})`);
  }

  // CREATE TABLE / INSERT / UPDATE / DELETE / DROP TABLE
  ret = await SQLExecDirect(hstmt3, "CREATE TABLE test_items (id INTEGER PRIMARY KEY, label TEXT, qty INTEGER)");
  if (ret !== SQL_SUCCESS) throw new Error("CREATE TABLE failed");
  ret = await SQLExecDirect(hstmt3, "INSERT INTO test_items (id, label, qty) VALUES (1, 'Widget', 10), (2, 'Gadget', 25)");
  if (ret !== SQL_SUCCESS) throw new Error("INSERT failed");
  ret = await SQLExecDirect(hstmt3, "UPDATE test_items SET qty = qty + 5 WHERE id = 1");
  if (ret !== SQL_SUCCESS) throw new Error("UPDATE failed");
  const updCount = { count: 0 };
  SQLRowCount(hstmt3, updCount);
  if (updCount.count !== 1) throw new Error(`Expected SQLRowCount=1 on UPDATE, got ${updCount.count}`);

  ret = await SQLExecDirect(hstmt3, "SELECT label, qty FROM test_items WHERE id = 1");
  if (ret !== SQL_SUCCESS || SQLFetch(hstmt3) !== SQL_SUCCESS) throw new Error("SELECT after UPDATE failed");
  if (SQLGetData(hstmt3, 2).value !== 15) throw new Error(`Expected qty=15, got ${SQLGetData(hstmt3, 2).value}`);

  // Verify SQLite file persisted to VFS with valid SQLite 3 magic header
  const dbBytes = await vfs.readBinaryFile(DEFAULT_SQLITE_DB_PATH);
  const header = new TextDecoder().decode(dbBytes.slice(0, 15));
  if (header !== "SQLite format 3") {
    throw new Error(`Expected valid SQLite 3 header in VFS, got: "${header}"`);
  }

  await SQLExecDirect(hstmt3, "DROP TABLE test_items");
  console.log(`✓ Real SQLite 3 WASM JOIN, DDL/DML, and VFS .db persistence (${dbBytes.byteLength} bytes) verified`);

  // Test 9: Live Supabase DSN errors must return SQL_ERROR (never fall back to mock data)
  console.log("Test 9: Live Supabase DSN error propagation (no silent fallback)...");
  const hdbcLiveRef = { handle: 0 };
  SQLAllocHandle(SQL_HANDLE_DBC, henv, hdbcLiveRef);
  const hdbcLive = hdbcLiveRef.handle as HDBC;
  SQLDriverConnect(hdbcLive, "DSN=Live_Test;URL=https://nonexistent.invalid;Key=secret-key;");

  const hstmtLiveRef = { handle: 0 };
  SQLAllocHandle(SQL_HANDLE_STMT, hdbcLive, hstmtLiveRef);
  const hstmtLive = hstmtLiveRef.handle as HSTMT;

  const liveWriteRet = await SQLExecDirect(hstmtLive, "DELETE FROM orders WHERE id = 10248");
  if (liveWriteRet !== SQL_ERROR) {
    throw new Error("Expected live Supabase DELETE to return SQL_ERROR instead of mutating local DB");
  }

  const liveSelectRet = await SQLExecDirect(hstmtLive, "SELECT * FROM employees");
  if (liveSelectRet !== SQL_ERROR) {
    throw new Error("Expected unreachable live Supabase SELECT to return SQL_ERROR instead of mock data");
  }
  SQLFreeHandle(SQL_HANDLE_STMT, hstmtLive);
  SQLDisconnect(hdbcLive);
  SQLFreeHandle(SQL_HANDLE_DBC, hdbcLive);
  console.log("✓ Live Supabase DSN returns SQL_ERROR on failure/unsupported writes");

  // Test 10: Free Handles & Disconnect
  console.log("Test 10: Cleanup and Free Handles...");
  SQLFreeHandle(SQL_HANDLE_STMT, hstmt);
  SQLFreeHandle(SQL_HANDLE_STMT, hstmt2);
  SQLFreeHandle(SQL_HANDLE_STMT, hstmt3);
  SQLDisconnect(hdbc);
  SQLDisconnect(hdbc2);
  SQLFreeHandle(SQL_HANDLE_DBC, hdbc);
  SQLFreeHandle(SQL_HANDLE_DBC, hdbc2);
  SQLFreeHandle(SQL_HANDLE_ENV, henv);
  console.log("✓ All handles released cleanly");

  console.log("\nALL SQLITE WASM + ODBC TESTS PASSED! 🗄️⚡🎉");
}

runOdbcTests().catch((err) => {
  console.error("ODBC test failed:", err);
  process.exit(1);
});
