import assert from "node:assert/strict";
import {
  DComStubManager,
  dcomStubManager,
  BroadcastChannelTransport,
  CoCreateInstanceEx,
  CreateObject,
  createDComProxy,
  CLSCTX_REMOTE_SERVER,
  S_OK,
  RPC_E_SERVERUNAVAILABLE,
  IID_IDispatch,
  IID_IUnknown,
  CLSID_CalcEngine,
  stringToGuid,
} from "../com";
import { comApis } from "../bridge/com";
import { Win32WasmRuntime } from "../wasm_bridge";

function writeGuid(mem: ArrayBuffer, ptr: number, guidStr: string) {
  const g = stringToGuid(guidStr);
  const view = new DataView(mem);
  view.setUint32(ptr + 0, g.Data1, true);
  view.setUint16(ptr + 4, g.Data2, true);
  view.setUint16(ptr + 6, g.Data3, true);
  for (let i = 0; i < 8; i++) view.setUint8(ptr + 8 + i, g.Data4[i]);
}

async function runDcomTests() {
  // 1. Local await CreateObject works (no createDispatchProxy thenable trap)
  const localCalc = await CreateObject("Calc.Engine");
  assert.equal(localCalc.Add(7, 8), 15);

  // 2. Cross-tab broadcast prefers remote tabs over same-tab loopback, runs once, and cleans up >2-tab race orphans
  const remoteTabA = new DComStubManager(new BroadcastChannelTransport("win32-dcom-bus"));
  const remoteTabB = new DComStubManager(new BroadcastChannelTransport("win32-dcom-bus"));
  const beforeLocal = dcomStubManager.getActiveStubs().length;

  const doc = await CreateObject("Notepad.Document", "broadcast://win32-dcom-bus");
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(dcomStubManager.getActiveStubs().length, beforeLocal, "same-tab stub manager should not answer when remote tabs exist");
  assert.equal(
    remoteTabA.getActiveStubs().length + remoteTabB.getActiveStubs().length,
    1,
    "losing tab's stub from >2-tab broadcast race should be auto-released"
  );

  await doc.AppendLine("hello");
  assert.equal(await doc.GetLineCount(), 1, "method must run exactly once (no double delivery)");

  doc.Release();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(remoteTabA.getActiveStubs().length + remoteTabB.getActiveStubs().length, 0, "Release() should revoke the remote stub");

  // 3. Targeted tab://<endpointId> activation + async DispatchObject method (Explorer.VFS.GetFiles)
  const pResults = [
    { pIID: IID_IUnknown, pItf: null as any, hr: -1 },
    { pIID: IID_IDispatch, pItf: null as any, hr: -1 },
  ];
  const res = await CoCreateInstanceEx(
    "Explorer.VFS",
    null,
    CLSCTX_REMOTE_SERVER,
    { pwszName: `tab://${remoteTabA.endpointId}` },
    2,
    pResults
  );
  assert.equal(res.hr, S_OK);
  assert.equal(pResults[0].hr, S_OK);
  assert.equal(pResults[1].hr, S_OK);

  const files = await pResults[1].pItf.GetFiles("C:\\");
  assert.ok(Array.isArray(files), "async DispatchObject method should await and clone cleanly over BroadcastChannel");
  res.ppv.Release();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(remoteTabA.getActiveStubs().length, 0);

  // 4. OXID_PING refreshes lastPing and reapStaleStubs() collects dead-client stubs
  const pingServer = new DComStubManager(new BroadcastChannelTransport("dcom-ping-test"), 60_000);
  const { oid, ipid } = pingServer.exportObject({ ping: () => "pong" });
  const stub = pingServer.getStub(ipid)!;
  stub.lastPing = Date.now() - 5000;
  const proxy = createDComProxy(oid, ipid, new BroadcastChannelTransport("dcom-ping-test"), 5000, true, 20);
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(Date.now() - stub.lastPing < 1000, "OXID_PING should keep stub alive");
  proxy.Release();
  pingServer.destroy();

  const reapServer = new DComStubManager(new BroadcastChannelTransport("dcom-reap-test"), 60_000);
  const leaked = reapServer.exportObject({ Release: () => 0 });
  reapServer.getStub(leaked.ipid)!.lastPing = Date.now() - 10_000;
  assert.equal(reapServer.reapStaleStubs(5_000), 1, "stale stub should be reaped");
  assert.equal(reapServer.getActiveStubs().length, 0);
  reapServer.destroy();

  // 5. WASM bridge CoCreateInstanceEx respects COSERVERINFO (fails cleanly without JSPI, activates remotely with JSPI)
  const rt = new Win32WasmRuntime();
  rt.memory = new WebAssembly.Memory({ initial: 2 });
  rt.table = new WebAssembly.Table({ initial: 4, element: "anyfunc" });
  const apis = comApis(rt);
  const clsidPtr = 1024;
  const iidPtr = 1056;
  const namePtr = 1088;
  const serverInfoPtr = 1200;
  const multiQiPtr = 1232;
  writeGuid(rt.memory.buffer, clsidPtr, CLSID_CalcEngine);
  writeGuid(rt.memory.buffer, iidPtr, IID_IUnknown);
  rt.writeWideString(namePtr, `tab://${remoteTabA.endpointId}`);
  const dv = new DataView(rt.memory.buffer);
  dv.setUint32(serverInfoPtr + 4, namePtr, true);
  dv.setUint32(multiQiPtr + 0, iidPtr, true);

  rt.jspiEnabled = false;
  assert.equal(apis.CoCreateInstanceEx(clsidPtr, 0, CLSCTX_REMOTE_SERVER, serverInfoPtr, 1, multiQiPtr), RPC_E_SERVERUNAVAILABLE);

  rt.jspiEnabled = true;
  const wasmHr = await apis.CoCreateInstanceEx(clsidPtr, 0, CLSCTX_REMOTE_SERVER, serverInfoPtr, 1, multiQiPtr);
  assert.equal(wasmHr, S_OK);
  assert.equal(remoteTabA.getActiveStubs().length, 1);
  const proxyObjPtr = new DataView(rt.memory.buffer).getUint32(multiQiPtr + 4, true);
  assert.ok(proxyObjPtr > 0);
  // Release through the actual Wasm IUnknown vtable slot 2
  const postView = new DataView(rt.memory.buffer);
  const vtblPtr = postView.getUint32(proxyObjPtr, true);
  const releaseFnIdx = postView.getUint32(vtblPtr + 8, true);
  (rt.table.get(releaseFnIdx) as Function)(proxyObjPtr);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(remoteTabA.getActiveStubs().length, 0);

  // 6. Unsupported ws:// fails fast
  const wsRes = await CoCreateInstanceEx("Calc.Engine", null, CLSCTX_REMOTE_SERVER, { pwszName: "ws://localhost:1234" });
  assert.equal(wsRes.hr, RPC_E_SERVERUNAVAILABLE);

  // 7. Loopback fallback still works when no remote tab is present
  remoteTabA.destroy();
  remoteTabB.destroy();
  const loopbackCalc = await CreateObject("Calc.Engine", "broadcast://win32-dcom-bus");
  assert.equal(await loopbackCalc.Add(20, 22), 42);
  loopbackCalc.Release();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(dcomStubManager.getActiveStubs().length, beforeLocal);

  console.log("✓ Cross-tab DCOM tests passed!");
  process.exit(0);
}

runDcomTests().catch((err) => {
  console.error("DCOM test failed:", err);
  process.exit(1);
});
