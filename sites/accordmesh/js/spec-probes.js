// Spec §6 "stop with visible errors" probes, run against the official runtime's own guards.
// Nothing here re-implements a check: each probe feeds a deliberately bad input to the
// unmodified runtime/ code and reports the error text the runtime itself produced.
// A probe passes only when the runtime refuses; any other outcome is shown as FAIL.

// A network whose front agent delegates to an agent that does not exist.
export const BROKEN_NETWORK_HOCON = `{
  "tools": [
    {
      "name": "front_desk",
      "function": { "description": "Front agent", "parameters": { "type": "object", "properties": {} } },
      "instructions": "Answer the visitor.",
      "tools": ["agent_that_does_not_exist"]
    }
  ]
}`;

async function capture(run) {
  try {
    const value = await run();
    return { threw: false, value };
  } catch (error) {
    return { threw: true, message: String(error?.message || error), code: error?.code || null };
  }
}

export async function runSpecProbes({ runtime, manifest, callerFolder, peerUrl, rogueUrl }) {
  const { parseHocon, AgentNetwork, validateNetwork, RemoteRegistry, consumeRemoteBudget, consumeAgentBudget, Engine } = runtime;
  const probes = [];

  // 1. Invalid network: the runtime's validator must reject it before anything runs.
  {
    const outcome = await capture(() => {
      const network = new AgentNetwork(parseHocon(BROKEN_NETWORK_HOCON), "broken_network");
      const validation = validateNetwork(network);
      if (validation.errors.length) {
        // The engine refuses to run any network whose validation has errors (engine.js);
        // the text below is the validator's own error list.
        throw new Error(validation.errors.join("; "));
      }
      return validation;
    });
    probes.push({
      id: "invalid_network",
      label: "Invalid network is refused",
      passed: outcome.threw,
      runtimeMessage: outcome.threw ? outcome.message : "Runtime accepted a broken network.",
      source: "runtime/kernel.js validateNetwork",
    });
  }

  // 2. Composition cycle: caller -> venue -> caller must be stopped by the runtime's registry.
  {
    const registry = new RemoteRegistry({ maxDepth: 5 });
    const caller = RemoteRegistry.peerOf(`${callerFolder}/accord_steward`, callerFolder);
    const peer = RemoteRegistry.peerOf(peerUrl, callerFolder);
    const outcome = await capture(() => registry.checkCycle([caller.key, peer.key], caller.folder, caller.name));
    probes.push({
      id: "composition_cycle",
      label: "Composition cycle is stopped",
      passed: outcome.threw && outcome.code === "COMPOSITION_CYCLE",
      runtimeMessage: outcome.threw ? outcome.message : "Runtime allowed a cycle.",
      source: "runtime/remote.js RemoteRegistry.checkCycle",
    });
  }

  // 3. Over-budget request: the same limits the engine sets for every visitor message.
  {
    const composition = {
      remoteCalls: 0,
      peerCalls: new Map(),
      maxRemoteCalls: 4,
      maxCallsPerPeer: 1,
      agentCalls: 0,
      maxAgentCalls: 24,
      deadline: Date.now() + 90_000,
    };
    const reasons = [];
    for (const key of ["venue", "catering", "av", "extra_peer", "fifth_peer"]) {
      reasons.push(consumeRemoteBudget(composition, key));
    }
    const repeat = consumeRemoteBudget({ ...composition, remoteCalls: 0, peerCalls: new Map([["venue", 1]]) }, "venue");
    const late = consumeAgentBudget({ ...composition, deadline: Date.now() - 1 });
    const overLimit = reasons[4];
    probes.push({
      id: "over_budget",
      label: "Over-budget request is stopped",
      passed: reasons.slice(0, 4).every((r) => r === null) && Boolean(overLimit) && Boolean(repeat) && Boolean(late),
      runtimeMessage: [overLimit, repeat, late].filter(Boolean).join(" · ") || "Runtime allowed an over-budget request.",
      source: "runtime/runner.js consumeRemoteBudget / consumeAgentBudget",
    });
  }

  // 4. Denied origin: the engine's own policy gate, with this site's published manifest.
  {
    const outcome = await capture(() =>
      Engine.prototype._assertAllowedPeer.call({ top: { manifest }, runtimeAllowedPeers: new Set() }, rogueUrl, manifest),
    );
    probes.push({
      id: "denied_origin",
      label: "Denied origin is refused before contact",
      passed: outcome.threw,
      runtimeMessage: outcome.threw ? outcome.message : "Runtime allowed a denied origin.",
      source: "runtime/engine.js Engine._assertAllowedPeer",
    });
  }

  return probes;
}

export async function loadRuntimeForProbes(runtimeBase) {
  const [hocon, kernel, remote, runner, engine] = await Promise.all([
    import(new URL("hocon.js", runtimeBase).href),
    import(new URL("kernel.js", runtimeBase).href),
    import(new URL("remote.js", runtimeBase).href),
    import(new URL("runner.js", runtimeBase).href),
    import(new URL("engine.js", runtimeBase).href),
  ]);
  return {
    parseHocon: hocon.parseHocon,
    AgentNetwork: kernel.AgentNetwork,
    validateNetwork: kernel.validateNetwork,
    RemoteRegistry: remote.RemoteRegistry,
    consumeRemoteBudget: runner.consumeRemoteBudget,
    consumeAgentBudget: runner.consumeAgentBudget,
    Engine: engine.Engine,
  };
}
