import type { Database, SqlJsStatic } from "sql.js";
import {
  SQL_SUCCESS,
  SQL_NO_DATA,
  SQL_ERROR,
  SQL_INVALID_HANDLE,
  SQL_HANDLE_ENV,
  SQL_HANDLE_DBC,
  SQL_HANDLE_STMT,
  SQL_ATTR_ODBC_VERSION,
  SQL_OV_ODBC3,
  SQL_VARCHAR,
  SQL_INTEGER,
  SQL_FLOAT,
  SQL_NULLABLE,
} from "./constants";
import type {
  HENV,
  HDBC,
  HSTMT,
  SQLHANDLE,
  SQLRETURN,
  ODBCColumnInfo,
  ODBCDataSource,
} from "./types";
import { vfs } from "./vfs";

export const DEFAULT_SQLITE_DB_PATH = "C:\\database\\northwind.db";

// --- Seed Dataset for the Local SQLite 3 (WASM) Northwind Database ---
export const DEMO_DATABASE_TABLES: Record<string, Array<Record<string, any>>> = {
  employees: [
    { id: 1, first_name: "John", last_name: "Doe", title: "Engineering Lead", department: "Engineering", salary: 98000, hire_date: "1995-04-12" },
    { id: 2, first_name: "Jane", last_name: "Smith", title: "Systems Architect", department: "Engineering", salary: 115000, hire_date: "1994-08-01" },
    { id: 3, first_name: "Michael", last_name: "Scott", title: "Regional Manager", department: "Management", salary: 85000, hire_date: "1996-03-15" },
    { id: 4, first_name: "Pam", last_name: "Beesly", title: "Office Administrator", department: "Operations", salary: 52000, hire_date: "1998-01-10" },
    { id: 5, first_name: "Jim", last_name: "Halpert", title: "Senior Sales Rep", department: "Sales", salary: 76000, hire_date: "1997-09-22" },
    { id: 6, first_name: "Dwight", last_name: "Schrute", title: "Assistant to Regional Manager", department: "Sales", salary: 74000, hire_date: "1996-11-05" },
  ],
  customers: [
    { id: "ALFKI", company_name: "Alfreds Futterkiste", contact_name: "Maria Anders", city: "Berlin", country: "Germany", phone: "030-0074321" },
    { id: "ANATR", company_name: "Ana Trujillo Emparedados", contact_name: "Ana Trujillo", city: "México D.F.", country: "Mexico", phone: "(5) 555-4729" },
    { id: "ANTON", company_name: "Antonio Moreno Taquería", contact_name: "Antonio Moreno", city: "México D.F.", country: "Mexico", phone: "(5) 555-3932" },
    { id: "BERGS", company_name: "Berglunds snabbköp", contact_name: "Christina Berglund", city: "Luleå", country: "Sweden", phone: "0921-12 34 65" },
    { id: "BLONP", company_name: "Blondel père et fils", contact_name: "Frédérique Citeaux", city: "Strasbourg", country: "France", phone: "88.60.15.31" },
  ],
  orders: [
    { id: 10248, customer_id: "ALFKI", order_date: "1998-07-04", total_amount: 440.0, status: "Shipped" },
    { id: 10249, customer_id: "ANATR", order_date: "1998-07-05", total_amount: 1863.4, status: "Shipped" },
    { id: 10250, customer_id: "ANTON", order_date: "1998-07-08", total_amount: 1550.0, status: "Processing" },
    { id: 10251, customer_id: "BERGS", order_date: "1998-07-08", total_amount: 654.06, status: "Shipped" },
    { id: 10252, customer_id: "BLONP", order_date: "1998-07-09", total_amount: 3597.9, status: "Pending" },
  ],
  products: [
    { id: 1, product_name: "Chai Tea", category: "Beverages", unit_price: 18.0, units_in_stock: 39 },
    { id: 2, product_name: "Chang Beer", category: "Beverages", unit_price: 19.0, units_in_stock: 17 },
    { id: 3, product_name: "Aniseed Syrup", category: "Condiments", unit_price: 10.0, units_in_stock: 13 },
    { id: 4, product_name: "Chef Anton's Cajun Seasoning", category: "Condiments", unit_price: 22.0, units_in_stock: 53 },
    { id: 5, product_name: "Grandma's Boysenberry Spread", category: "Condiments", unit_price: 25.0, units_in_stock: 120 },
  ],
};

// --- DSN Registry (Non-secret metadata persisted via localStorage) ---
const DEFAULT_DSNS: ODBCDataSource[] = [
  {
    dsn: "SQLite_Northwind",
    driver: "SQLite 3 WASM Driver",
    description: "Local SQLite 3 (WASM) Northwind Database",
    url: `sqlite://${DEFAULT_SQLITE_DB_PATH}`,
    schema: "main",
    isDefault: true,
  },
  {
    dsn: "Supabase_Demo",
    driver: "SQLite 3 WASM Driver",
    description: "Local SQLite 3 (WASM) Sandbox (Northwind alias)",
    url: `sqlite://${DEFAULT_SQLITE_DB_PATH}`,
    schema: "main",
    isDefault: false,
  },
  {
    dsn: "Supabase_Production",
    driver: "Supabase PostgreSQL Driver",
    description: "Live Supabase Project Connection (session key only)",
    url: "",
    apiKey: "",
    schema: "public",
    isDefault: false,
  },
];

const DSN_STORAGE_KEY = "win32_odbc_dsns";

export class ODBCDataSourceManager {
  private dsns: ODBCDataSource[] = [];

  constructor() {
    this.loadDsns();
  }

  private loadDsns(): void {
    if (typeof localStorage !== "undefined") {
      try {
        const stored = localStorage.getItem(DSN_STORAGE_KEY);
        if (stored) {
          const parsed: ODBCDataSource[] = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.dsns = parsed;
            // Ensure default SQLite DSN exists for existing browser profiles
            if (!this.getDsn("SQLite_Northwind")) {
              this.dsns.unshift({ ...DEFAULT_DSNS[0] });
            }
            return;
          }
        }
      } catch {}
    }
    this.dsns = DEFAULT_DSNS.map((d) => ({ ...d }));
  }

  public saveDsns(): void {
    if (typeof localStorage !== "undefined") {
      try {
        // Keep API keys in memory for the current session only — never write secrets to localStorage
        const sanitized = this.dsns.map(({ apiKey: _secret, ...rest }) => rest);
        localStorage.setItem(DSN_STORAGE_KEY, JSON.stringify(sanitized));
      } catch {}
    }
  }

  public getDsns(): ODBCDataSource[] {
    return [...this.dsns];
  }

  public getDsn(name: string): ODBCDataSource | undefined {
    return this.dsns.find((d) => d.dsn.toLowerCase() === name.toLowerCase());
  }

  public setDsn(dsn: ODBCDataSource): void {
    const idx = this.dsns.findIndex((d) => d.dsn.toLowerCase() === dsn.dsn.toLowerCase());
    if (idx >= 0) {
      this.dsns[idx] = dsn;
    } else {
      this.dsns.push(dsn);
    }
    this.saveDsns();
  }

  public removeDsn(name: string): boolean {
    const idx = this.dsns.findIndex((d) => d.dsn.toLowerCase() === name.toLowerCase());
    if (idx >= 0) {
      this.dsns.splice(idx, 1);
      this.saveDsns();
      return true;
    }
    return false;
  }
}

export const odbcManager = new ODBCDataSourceManager();

// --- Lazy SQLite 3 WASM (sql.js) Loader & VFS-Backed Database Cache ---
let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = (async () => {
      const mod: any = await import("sql.js");
      const initSqlJs = mod.default || mod;
      const isNode = typeof process !== "undefined" && Boolean(process.versions?.node);
      if (isNode) {
        return await initSqlJs();
      }
      const wasmUrl = (await import("sql.js/dist/sql-wasm-browser.wasm?url")).default;
      return await initSqlJs({ locateFile: () => wasmUrl });
    })();
  }
  return sqlJsPromise;
}

function seedNorthwindTables(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY,
      first_name TEXT,
      last_name TEXT,
      title TEXT,
      department TEXT,
      salary INTEGER,
      hire_date TEXT
    );
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      company_name TEXT,
      contact_name TEXT,
      city TEXT,
      country TEXT,
      phone TEXT
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
      customer_id TEXT,
      order_date TEXT,
      total_amount REAL,
      status TEXT
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      product_name TEXT,
      category TEXT,
      unit_price REAL,
      units_in_stock INTEGER
    );
  `);

  for (const [tableName, rows] of Object.entries(DEMO_DATABASE_TABLES)) {
    if (rows.length === 0) continue;
    const cols = Object.keys(rows[0]);
    const placeholders = cols.map(() => "?").join(", ");
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO ${tableName} (${cols.join(", ")}) VALUES (${placeholders})`
    );
    try {
      for (const row of rows) {
        stmt.run(cols.map((c) => row[c] ?? null));
      }
    } finally {
      stmt.free();
    }
  }
}

function isLiveSupabaseConfig(config: ODBCDataSource): boolean {
  return Boolean(
    config.url &&
      config.url.startsWith("http") &&
      !config.url.includes("demo.supabase.co")
  );
}

function resolveSqliteDbPath(config: ODBCDataSource): string {
  if (config.url && config.url.toLowerCase().startsWith("sqlite://")) {
    const raw = config.url.slice("sqlite://".length).trim();
    if (raw) return raw;
  }
  return DEFAULT_SQLITE_DB_PATH;
}

function inferOdbcColumns(colNames: string[], rows: any[][]): ODBCColumnInfo[] {
  return colNames.map((name, colIdx) => {
    let sampleVal: any = null;
    for (const row of rows) {
      if (row[colIdx] !== null && row[colIdx] !== undefined) {
        sampleVal = row[colIdx];
        break;
      }
    }

    let dataType = SQL_VARCHAR;
    let size = 255;
    if (typeof sampleVal === "number") {
      dataType = Number.isInteger(sampleVal) ? SQL_INTEGER : SQL_FLOAT;
      size = 8;
    }

    return {
      name,
      dataType,
      columnSize: size,
      decimalDigits: 0,
      nullable: SQL_NULLABLE,
    };
  });
}

// --- Internal ODBC Handle Records ---
interface EnvironmentRecord {
  handle: HENV;
  version: number;
}

interface ConnectionRecord {
  handle: HDBC;
  env: HENV;
  connected: boolean;
  dsn: string;
  config: ODBCDataSource;
}

interface StatementRecord {
  handle: HSTMT;
  dbc: HDBC;
  query: string;
  columns: ODBCColumnInfo[];
  rows: any[][];
  affectedRows: number;
  currentRowIndex: number;
  lastError: string | null;
}

let nextOdbcHandle = 2000;

export class Win32ODBCEngine {
  private envs = new Map<HENV, EnvironmentRecord>();
  private dbcs = new Map<HDBC, ConnectionRecord>();
  private stmts = new Map<HSTMT, StatementRecord>();
  private sqliteDbs = new Map<string, Promise<Database>>();

  private async getSqliteDatabase(dbPath: string): Promise<Database> {
    const key = dbPath.toLowerCase();
    let dbPromise = this.sqliteDbs.get(key);
    if (!dbPromise) {
      dbPromise = (async () => {
        const SQL = await getSqlJs();
        let existingBytes: Uint8Array | null = null;
        try {
          if (await vfs.FileExists(dbPath)) {
            const bytes = await vfs.readBinaryFile(dbPath);
            if (bytes.byteLength >= 16) {
              existingBytes = bytes;
            }
          }
        } catch {}

        if (existingBytes) {
          try {
            return new SQL.Database(existingBytes);
          } catch (err) {
            console.warn(`Corrupted SQLite file at ${dbPath}, re-seeding:`, err);
          }
        }

        const db = new SQL.Database();
        seedNorthwindTables(db);
        await this.persistSqliteDatabase(dbPath, db);
        return db;
      })();
      this.sqliteDbs.set(key, dbPromise);
    }
    return dbPromise;
  }

  private async persistSqliteDatabase(dbPath: string, db: Database): Promise<void> {
    try {
      const bytes = db.export();
      await vfs.writeBinaryFile(dbPath, bytes);
    } catch (err) {
      console.warn(`Failed to persist SQLite database to ${dbPath}:`, err);
    }
  }

  public async resetSqliteDatabase(dbPath = DEFAULT_SQLITE_DB_PATH): Promise<void> {
    const key = dbPath.toLowerCase();
    const existing = this.sqliteDbs.get(key);
    if (existing) {
      try {
        (await existing).close();
      } catch {}
      this.sqliteDbs.delete(key);
    }
    try {
      if (await vfs.FileExists(dbPath)) {
        await vfs.DeleteFile(dbPath);
      }
    } catch {}
  }

  // --- SQLAllocHandle ---
  public SQLAllocHandle(
    handleType: number,
    inputHandle: SQLHANDLE,
    outputHandleRef: { handle: SQLHANDLE }
  ): SQLRETURN {
    const handle = ++nextOdbcHandle;
    outputHandleRef.handle = handle;

    switch (handleType) {
      case SQL_HANDLE_ENV:
        this.envs.set(handle, { handle, version: SQL_OV_ODBC3 });
        return SQL_SUCCESS;

      case SQL_HANDLE_DBC: {
        const env = this.envs.get(inputHandle);
        if (!env) return SQL_INVALID_HANDLE;
        this.dbcs.set(handle, {
          handle,
          env: inputHandle,
          connected: false,
          dsn: "",
          config: {
            dsn: "",
            driver: "SQLite 3 WASM Driver",
            url: `sqlite://${DEFAULT_SQLITE_DB_PATH}`,
            schema: "main",
          },
        });
        return SQL_SUCCESS;
      }

      case SQL_HANDLE_STMT: {
        const dbc = this.dbcs.get(inputHandle);
        if (!dbc) return SQL_INVALID_HANDLE;
        this.stmts.set(handle, {
          handle,
          dbc: inputHandle,
          query: "",
          columns: [],
          rows: [],
          affectedRows: 0,
          currentRowIndex: -1,
          lastError: null,
        });
        return SQL_SUCCESS;
      }

      default:
        return SQL_ERROR;
    }
  }

  // --- SQLSetEnvAttr ---
  public SQLSetEnvAttr(
    envHandle: HENV,
    attribute: number,
    value: any,
    _stringLength = 0
  ): SQLRETURN {
    const env = this.envs.get(envHandle);
    if (!env) return SQL_INVALID_HANDLE;
    if (attribute === SQL_ATTR_ODBC_VERSION) {
      env.version = value;
      return SQL_SUCCESS;
    }
    return SQL_SUCCESS;
  }

  // --- SQLFreeHandle ---
  public SQLFreeHandle(handleType: number, handle: SQLHANDLE): SQLRETURN {
    switch (handleType) {
      case SQL_HANDLE_ENV:
        return this.envs.delete(handle) ? SQL_SUCCESS : SQL_INVALID_HANDLE;
      case SQL_HANDLE_DBC:
        return this.dbcs.delete(handle) ? SQL_SUCCESS : SQL_INVALID_HANDLE;
      case SQL_HANDLE_STMT:
        return this.stmts.delete(handle) ? SQL_SUCCESS : SQL_INVALID_HANDLE;
      default:
        return SQL_INVALID_HANDLE;
    }
  }

  // --- SQLConnect ---
  public SQLConnect(
    dbcHandle: HDBC,
    serverName: string,
    _nameLength1?: number,
    _userName?: string,
    _nameLength2?: number,
    authentication?: string,
    _nameLength3?: number
  ): SQLRETURN {
    const dbc = this.dbcs.get(dbcHandle);
    if (!dbc) return SQL_INVALID_HANDLE;

    const existing = odbcManager.getDsn(serverName);
    const dsnConfig: ODBCDataSource = existing
      ? { ...existing, apiKey: authentication || existing.apiKey }
      : {
          dsn: serverName,
          driver: "SQLite 3 WASM Driver",
          url: `sqlite://${DEFAULT_SQLITE_DB_PATH}`,
          apiKey: authentication || "",
          schema: "main",
        };

    dbc.connected = true;
    dbc.dsn = serverName;
    dbc.config = dsnConfig;
    return SQL_SUCCESS;
  }

  // --- SQLDriverConnect ---
  public SQLDriverConnect(
    dbcHandle: HDBC,
    inConnectionString: string
  ): SQLRETURN {
    const dbc = this.dbcs.get(dbcHandle);
    if (!dbc) return SQL_INVALID_HANDLE;

    const parsed = this.parseConnectionString(inConnectionString);
    const dsnName = parsed.DSN || "SQLite_Northwind";
    const existing = odbcManager.getDsn(dsnName);

    dbc.connected = true;
    dbc.dsn = dsnName;
    dbc.config = {
      dsn: dsnName,
      driver: parsed.DRIVER || existing?.driver || "SQLite 3 WASM Driver",
      url: parsed.URL || parsed.DATABASE || existing?.url || `sqlite://${DEFAULT_SQLITE_DB_PATH}`,
      apiKey: parsed.KEY || parsed.APIKEY || existing?.apiKey || "",
      schema: parsed.SCHEMA || existing?.schema || "main",
    };

    return SQL_SUCCESS;
  }

  // --- SQLDisconnect ---
  public SQLDisconnect(dbcHandle: HDBC): SQLRETURN {
    const dbc = this.dbcs.get(dbcHandle);
    if (!dbc) return SQL_INVALID_HANDLE;
    dbc.connected = false;
    return SQL_SUCCESS;
  }

  // --- SQLExecDirect ---
  public async SQLExecDirect(
    stmtHandle: HSTMT,
    sqlQuery: string
  ): Promise<SQLRETURN> {
    const stmt = this.stmts.get(stmtHandle);
    if (!stmt) return SQL_INVALID_HANDLE;

    const dbc = this.dbcs.get(stmt.dbc);
    if (!dbc || !dbc.connected) {
      stmt.lastError = "Connection not open";
      return SQL_ERROR;
    }

    stmt.query = sqlQuery;
    stmt.currentRowIndex = -1;
    stmt.lastError = null;

    try {
      const res = await this.executeSqlQuery(sqlQuery, dbc.config);
      stmt.columns = res.columns;
      stmt.rows = res.rows;
      stmt.affectedRows = res.affectedRows ?? res.rows.length;
      return SQL_SUCCESS;
    } catch (err: any) {
      stmt.columns = [];
      stmt.rows = [];
      stmt.affectedRows = 0;
      stmt.lastError = err?.message || String(err);
      return SQL_ERROR;
    }
  }

  // --- SQLFetch ---
  public SQLFetch(stmtHandle: HSTMT): SQLRETURN {
    const stmt = this.stmts.get(stmtHandle);
    if (!stmt) return SQL_INVALID_HANDLE;

    if (stmt.currentRowIndex + 1 < stmt.rows.length) {
      stmt.currentRowIndex++;
      return SQL_SUCCESS;
    }

    return SQL_NO_DATA;
  }

  // --- SQLGetData ---
  public SQLGetData(
    stmtHandle: HSTMT,
    colIndex1Based: number
  ): { status: SQLRETURN; value: any } {
    const stmt = this.stmts.get(stmtHandle);
    if (!stmt) return { status: SQL_INVALID_HANDLE, value: null };

    if (stmt.currentRowIndex < 0 || stmt.currentRowIndex >= stmt.rows.length) {
      return { status: SQL_NO_DATA, value: null };
    }

    const row = stmt.rows[stmt.currentRowIndex];
    const val = row[colIndex1Based - 1];
    return { status: SQL_SUCCESS, value: val };
  }

  // --- SQLNumResultCols ---
  public SQLNumResultCols(
    stmtHandle: HSTMT,
    countRef: { count: number }
  ): SQLRETURN {
    const stmt = this.stmts.get(stmtHandle);
    if (!stmt) return SQL_INVALID_HANDLE;
    countRef.count = stmt.columns.length;
    return SQL_SUCCESS;
  }

  // --- SQLDescribeCol ---
  public SQLDescribeCol(
    stmtHandle: HSTMT,
    colNumber1Based: number
  ): { status: SQLRETURN; column: ODBCColumnInfo | null } {
    const stmt = this.stmts.get(stmtHandle);
    if (!stmt) return { status: SQL_INVALID_HANDLE, column: null };

    const idx = colNumber1Based - 1;
    if (idx < 0 || idx >= stmt.columns.length) {
      return { status: SQL_ERROR, column: null };
    }

    return { status: SQL_SUCCESS, column: stmt.columns[idx] };
  }

  // --- SQLRowCount ---
  public SQLRowCount(
    stmtHandle: HSTMT,
    countRef: { count: number }
  ): SQLRETURN {
    const stmt = this.stmts.get(stmtHandle);
    if (!stmt) return SQL_INVALID_HANDLE;
    countRef.count = stmt.rows.length > 0 ? stmt.rows.length : stmt.affectedRows;
    return SQL_SUCCESS;
  }

  // --- SQLGetDiagRec ---
  public SQLGetDiagRec(
    handleType: number,
    handle: SQLHANDLE
  ): { sqlState: string; nativeError: number; message: string } {
    if (handleType === SQL_HANDLE_STMT) {
      const stmt = this.stmts.get(handle);
      if (stmt && stmt.lastError) {
        return {
          sqlState: "42000",
          nativeError: 1,
          message: stmt.lastError,
        };
      }
    }
    return {
      sqlState: "00000",
      nativeError: 0,
      message: "No error",
    };
  }

  // --- Connection String Parser ---
  public parseConnectionString(connStr: string): Record<string, string> {
    const result: Record<string, string> = {};
    const tokens = connStr.split(";").map((t) => t.trim()).filter(Boolean);
    for (const token of tokens) {
      const eqIdx = token.indexOf("=");
      if (eqIdx > 0) {
        const k = token.substring(0, eqIdx).trim().toUpperCase();
        const v = token.substring(eqIdx + 1).trim();
        result[k] = v;
      }
    }
    return result;
  }

  // --- SQL Execution Engine (SQLite 3 WASM + Optional Live Supabase PostgREST) ---
  public async executeSqlQuery(
    sql: string,
    config: ODBCDataSource
  ): Promise<{ columns: ODBCColumnInfo[]; rows: any[][]; affectedRows?: number }> {
    const cleanSql = sql.trim();
    if (!cleanSql) {
      throw new Error("Empty SQL statement");
    }

    // Live Supabase PostgREST DSN: never silently fall back to local data on errors
    if (isLiveSupabaseConfig(config)) {
      if (typeof fetch !== "function") {
        throw new Error("fetch() is unavailable for live Supabase PostgREST DSN");
      }
      const single = cleanSql.replace(/;+$/, "");
      const selectMatch = single.match(
        /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+(.+?))?(?:\s+LIMIT\s+(\d+))?$/i
      );
      if (!selectMatch) {
        throw new Error(
          "Live Supabase PostgREST driver only supports SELECT queries; use SQLite_Northwind for full SQL writes/DDL."
        );
      }
      const limit = selectMatch[5] ? parseInt(selectMatch[5], 10) : undefined;
      return await this.fetchSupabasePostgREST(
        config,
        selectMatch[2].trim().toLowerCase(),
        selectMatch[1].trim(),
        selectMatch[3]?.trim(),
        selectMatch[4]?.trim(),
        limit
      );
    }

    // Local SQLite 3 (WASM) execution persisted to VFS
    const dbPath = resolveSqliteDbPath(config);
    const db = await this.getSqliteDatabase(dbPath);

    let lastColNames: string[] = [];
    let lastRows: any[][] = [];
    let mutated = false;
    let totalModified = 0;

    for (const statement of db.iterateStatements(cleanSql)) {
      const colNames = statement.getColumnNames();
      const rows: any[][] = [];
      while (statement.step()) {
        rows.push(statement.get());
      }
      if (colNames.length > 0) {
        lastColNames = colNames;
        lastRows = rows;
      } else {
        const modCount = db.getRowsModified();
        totalModified += modCount;
        mutated = true;
      }
    }

    if (mutated) {
      await this.persistSqliteDatabase(dbPath, db);
    }

    const columns = inferOdbcColumns(lastColNames, lastRows);
    return {
      columns,
      rows: lastRows,
      affectedRows: lastRows.length > 0 ? lastRows.length : totalModified,
    };
  }

  // --- Real Supabase PostgREST Fetcher ---
  private async fetchSupabasePostgREST(
    config: ODBCDataSource,
    table: string,
    selectCols: string,
    where?: string,
    orderBy?: string,
    limit?: number
  ): Promise<{ columns: ODBCColumnInfo[]; rows: any[][] }> {
    const baseUrl = config.url!.replace(/\/+$/, "");
    const params = new URLSearchParams();

    params.set("select", selectCols);

    if (where) {
      const eqMatch = where.match(/^([a-zA-Z0-9_]+)\s*=\s*['"]?(.+?)['"]?$/);
      if (eqMatch) {
        params.set(eqMatch[1], `eq.${eqMatch[2]}`);
      }
      const gtMatch = where.match(/^([a-zA-Z0-9_]+)\s*>\s*([0-9.]+)/);
      if (gtMatch) {
        params.set(gtMatch[1], `gt.${gtMatch[2]}`);
      }
    }

    if (orderBy) {
      const [c, d] = orderBy.split(/\s+/);
      params.set("order", `${c}.${d?.toLowerCase() === "desc" ? "desc" : "asc"}`);
    }

    if (limit !== undefined) {
      params.set("limit", String(limit));
    }

    const fullUrl = `${baseUrl}/rest/v1/${table}?${params.toString()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Prefer": "count=exact",
    };

    if (config.apiKey) {
      headers["apikey"] = config.apiKey;
      headers["Authorization"] = `Bearer ${config.apiKey}`;
    }

    const resp = await fetch(fullUrl, { headers });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Supabase PostgREST Error (${resp.status}): ${errText}`);
    }

    const data: any[] = await resp.json();
    if (!Array.isArray(data)) {
      throw new Error("Invalid Supabase response: expected array of objects");
    }

    if (data.length === 0) {
      return {
        columns: [{ name: "result", dataType: SQL_VARCHAR, columnSize: 255, decimalDigits: 0, nullable: SQL_NULLABLE }],
        rows: [],
      };
    }

    const colNames = Object.keys(data[0]);
    const rows = data.map((item) => colNames.map((col) => item[col]));
    return { columns: inferOdbcColumns(colNames, rows), rows };
  }

  // --- Test Connection Utility ---
  public async testConnection(config: ODBCDataSource): Promise<{ ok: boolean; message: string }> {
    if (!isLiveSupabaseConfig(config)) {
      try {
        const dbPath = resolveSqliteDbPath(config);
        const db = await this.getSqliteDatabase(dbPath);
        const res = db.exec("SELECT sqlite_version() AS ver, (SELECT COUNT(*) FROM sqlite_master WHERE type='table') AS tables");
        const ver = res[0]?.values[0]?.[0] ?? "3.x";
        const tableCount = res[0]?.values[0]?.[1] ?? 0;
        return {
          ok: true,
          message: `Connected to SQLite ${ver} (WASM) at ${dbPath} (${tableCount} tables accessible).`,
        };
      } catch (err: any) {
        return {
          ok: false,
          message: `SQLite WASM initialization failed:\n${err?.message || String(err)}`,
        };
      }
    }

    if (typeof fetch !== "function") {
      return { ok: false, message: "fetch() unavailable for live Supabase connection." };
    }

    try {
      const baseUrl = config.url!.replace(/\/+$/, "");
      const headers: Record<string, string> = {
        "apikey": config.apiKey || "",
        "Authorization": `Bearer ${config.apiKey || ""}`,
      };

      const resp = await fetch(`${baseUrl}/rest/v1/`, { headers });
      if (resp.ok || resp.status === 200 || resp.status === 404) {
        return {
          ok: true,
          message: `Connection Test: SUCCESS!\nSuccessfully authenticated with Supabase gateway at:\n${config.url}`,
        };
      }
      return {
        ok: false,
        message: `Connection failed with HTTP ${resp.status} - ${resp.statusText}`,
      };
    } catch (err: any) {
      return {
        ok: false,
        message: `Network/CORS error reaching Supabase endpoint:\n${err?.message || String(err)}`,
      };
    }
  }
}

// Global ODBC Engine Singleton
export const odbc = new Win32ODBCEngine();

// Functional Win32 ODBC API Exports
export const SQLAllocHandle = (
  handleType: number,
  inputHandle: SQLHANDLE,
  outputHandleRef: { handle: SQLHANDLE }
) => odbc.SQLAllocHandle(handleType, inputHandle, outputHandleRef);

export const SQLSetEnvAttr = (
  envHandle: HENV,
  attribute: number,
  value: any,
  stringLength = 0
) => odbc.SQLSetEnvAttr(envHandle, attribute, value, stringLength);

export const SQLFreeHandle = (handleType: number, handle: SQLHANDLE) =>
  odbc.SQLFreeHandle(handleType, handle);

export const SQLConnect = (
  dbcHandle: HDBC,
  serverName: string,
  nameLength1?: number,
  userName?: string,
  nameLength2?: number,
  authentication?: string,
  nameLength3?: number
) =>
  odbc.SQLConnect(
    dbcHandle,
    serverName,
    nameLength1,
    userName,
    nameLength2,
    authentication,
    nameLength3
  );

export const SQLDriverConnect = (
  dbcHandle: HDBC,
  inConnectionString: string
) => odbc.SQLDriverConnect(dbcHandle, inConnectionString);

export const SQLDisconnect = (dbcHandle: HDBC) => odbc.SQLDisconnect(dbcHandle);

export const SQLExecDirect = (stmtHandle: HSTMT, sqlQuery: string) =>
  odbc.SQLExecDirect(stmtHandle, sqlQuery);

export const SQLFetch = (stmtHandle: HSTMT) => odbc.SQLFetch(stmtHandle);

export const SQLGetData = (stmtHandle: HSTMT, colIndex1Based: number) =>
  odbc.SQLGetData(stmtHandle, colIndex1Based);

export const SQLNumResultCols = (
  stmtHandle: HSTMT,
  countRef: { count: number }
) => odbc.SQLNumResultCols(stmtHandle, countRef);

export const SQLDescribeCol = (
  stmtHandle: HSTMT,
  colNumber1Based: number
) => odbc.SQLDescribeCol(stmtHandle, colNumber1Based);

export const SQLRowCount = (stmtHandle: HSTMT, countRef: { count: number }) =>
  odbc.SQLRowCount(stmtHandle, countRef);

export const SQLGetDiagRec = (handleType: number, handle: SQLHANDLE) =>
  odbc.SQLGetDiagRec(handleType, handle);
