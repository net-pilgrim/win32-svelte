import type { BridgeContext } from "./context";
import { odbc } from "../odbc";
import {
  SQL_SUCCESS,
  SQL_ERROR,
  SQL_NO_DATA,
  SQL_INVALID_HANDLE,
} from "../constants";

const SQL_C_SLONG = -16;
const SQL_C_LONG = 4;

export function odbcApis(ctx: BridgeContext) {
  const execDirect = (hStmt: number, szSqlStr: number, cbSqlStr: number): number | Promise<number> => {
    if (!ctx.memory || !szSqlStr) return SQL_ERROR;
    let sql = ctx.readCString(szSqlStr, "SQLExecDirectA");
    if (cbSqlStr > 0 && sql.length > cbSqlStr) {
      sql = sql.slice(0, cbSqlStr);
    }
    if (ctx.jspiEnabled) {
      return odbc.SQLExecDirect(hStmt, sql);
    }
    // Sync fallback for non-JSPI runtimes: fire and return SQL_SUCCESS
    odbc.SQLExecDirect(hStmt, sql).catch(() => {});
    return SQL_SUCCESS;
  };

  const mod: Record<string, any> = {
    SQLAllocHandle: (handleType: number, inputHandle: number, outputHandlePtr: number) => {
      if (!ctx.memory || !outputHandlePtr) return SQL_ERROR;
      const outRef = { handle: 0 };
      const ret = odbc.SQLAllocHandle(handleType, inputHandle, outRef);
      if (ret === SQL_SUCCESS) {
        new DataView(ctx.memory.buffer).setUint32(outputHandlePtr, outRef.handle, true);
      }
      return ret;
    },

    SQLSetEnvAttr: (envHandle: number, attribute: number, valuePtr: number, _strLen: number) => {
      return odbc.SQLSetEnvAttr(envHandle, attribute, valuePtr);
    },

    SQLConnectA: (
      hDbc: number,
      szDsn: number,
      cbDsn: number,
      szUid: number,
      _cbUid: number,
      szAuth: number,
      _cbAuth: number
    ) => {
      if (!ctx.memory) return SQL_ERROR;
      let dsn = szDsn ? ctx.readCString(szDsn, "SQLConnectA:dsn") : "Supabase_Demo";
      if (cbDsn > 0 && dsn.length > cbDsn) dsn = dsn.slice(0, cbDsn);
      const uid = szUid ? ctx.readCString(szUid) : "";
      const pwd = szAuth ? ctx.readCString(szAuth) : "";
      return odbc.SQLConnect(hDbc, dsn, cbDsn, uid, _cbUid, pwd, _cbAuth);
    },
    SQLConnect: (...args: any[]) => mod.SQLConnectA(...args),

    SQLDisconnect: (hDbc: number) => odbc.SQLDisconnect(hDbc),

    SQLExecDirectA: (hStmt: number, szSqlStr: number, cbSqlStr: number) =>
      execDirect(hStmt, szSqlStr, cbSqlStr),
    SQLExecDirect: (...args: any[]) => mod.SQLExecDirectA(...args),

    SQLFetch: (hStmt: number) => odbc.SQLFetch(hStmt),

    SQLNumResultCols: (hStmt: number, pccol: number) => {
      if (!ctx.memory || !pccol) return SQL_ERROR;
      const ref = { count: 0 };
      const ret = odbc.SQLNumResultCols(hStmt, ref);
      if (ret === SQL_SUCCESS) {
        new DataView(ctx.memory.buffer).setInt16(pccol, ref.count, true);
      }
      return ret;
    },

    SQLDescribeColA: (
      hStmt: number,
      colNum: number,
      colNamePtr: number,
      bufLen: number,
      nameLenPtr: number,
      dataTypePtr: number,
      colSizePtr: number,
      decDigitsPtr: number,
      nullablePtr: number
    ) => {
      if (!ctx.memory) return SQL_ERROR;
      const res = odbc.SQLDescribeCol(hStmt, colNum);
      if (res.status !== SQL_SUCCESS || !res.column) return res.status;
      const dv = new DataView(ctx.memory.buffer);
      if (colNamePtr && bufLen > 0) {
        const written = ctx.writeCString(colNamePtr, res.column.name, bufLen, "SQLDescribeColA");
        if (nameLenPtr) dv.setInt16(nameLenPtr, written, true);
      } else if (nameLenPtr) {
        dv.setInt16(nameLenPtr, res.column.name.length, true);
      }
      if (dataTypePtr) dv.setInt16(dataTypePtr, res.column.dataType, true);
      if (colSizePtr) dv.setUint32(colSizePtr, res.column.columnSize, true);
      if (decDigitsPtr) dv.setInt16(decDigitsPtr, res.column.decimalDigits, true);
      if (nullablePtr) dv.setInt16(nullablePtr, res.column.nullable, true);
      return SQL_SUCCESS;
    },
    SQLDescribeCol: (...args: any[]) => mod.SQLDescribeColA(...args),

    SQLGetData: (
      hStmt: number,
      colNum: number,
      targetType: number,
      targetValuePtr: number,
      bufLen: number,
      strLenOrIndPtr: number
    ) => {
      if (!ctx.memory) return SQL_ERROR;
      const res = odbc.SQLGetData(hStmt, colNum);
      if (res.status !== SQL_SUCCESS) return res.status;

      const dv = new DataView(ctx.memory.buffer);
      if (res.value === null || res.value === undefined) {
        if (strLenOrIndPtr) dv.setInt32(strLenOrIndPtr, -1 /* SQL_NULL_DATA */, true);
        if (targetValuePtr && bufLen > 0) ctx.writeCString(targetValuePtr, "", bufLen);
        return SQL_SUCCESS;
      }

      if (targetType === SQL_C_SLONG || targetType === SQL_C_LONG) {
        const num = Number(res.value) | 0;
        if (targetValuePtr) dv.setInt32(targetValuePtr, num, true);
        if (strLenOrIndPtr) dv.setInt32(strLenOrIndPtr, 4, true);
        return SQL_SUCCESS;
      }

      const str = String(res.value);
      const written = targetValuePtr && bufLen > 0
        ? ctx.writeCString(targetValuePtr, str, bufLen, "SQLGetData")
        : 0;
      if (strLenOrIndPtr) dv.setInt32(strLenOrIndPtr, written, true);
      return SQL_SUCCESS;
    },

    SQLFreeHandle: (handleType: number, handle: number) => {
      if (!handle) return SQL_INVALID_HANDLE;
      return odbc.SQLFreeHandle(handleType, handle);
    },
  };

  return mod;
}
