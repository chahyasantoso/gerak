# usage: python count.py <subagents-or-brain folder> <agent id> [<agent id> ...]
# Prints, per agent: model, context at the first and last turn (end = context + output),
# total output tokens, turns and tool calls, then the input tokens summed over every turn: uncached input,
# cache writes and cache reads. Supports Claude subagent JSONL and Antigravity transcripts.
import json, os, sys


def count_claude(path):
    lines = [json.loads(l) for l in open(path, encoding="utf8") if l.strip()]
    models = sorted({l["message"].get("model") for l in lines if l.get("type") == "assistant" and l["message"].get("model")})
    msgs, order = {}, []
    for l in lines:
        if l.get("type") != "assistant":
            continue
        m = l["message"]
        i = m["id"]
        if i not in msgs:
            msgs[i] = {"u": m["usage"], "tools": 0}
            order.append(i)
        msgs[i]["u"] = m["usage"]
        msgs[i]["tools"] += sum(1 for c in m["content"] if c["type"] == "tool_use")
    total = lambda u: u["input_tokens"] + u["cache_creation_input_tokens"] + u["cache_read_input_tokens"]
    ctx = lambda u: total(u["iterations"][0]) if len(u.get("iterations") or []) > 1 else total(u)
    first = ctx(msgs[order[0]]["u"])
    last = msgs[order[-1]]["u"]
    output = sum(msgs[i]["u"]["output_tokens"] for i in order)
    tools = sum(msgs[i]["tools"] for i in order)
    inputs = {
        "input": sum(msgs[i]["u"]["input_tokens"] for i in order),
        "cache_write": sum(msgs[i]["u"]["cache_creation_input_tokens"] for i in order),
        "cache_read": sum(msgs[i]["u"]["cache_read_input_tokens"] for i in order),
    }
    return models, first, ctx(last) + last["output_tokens"], output, len(order), tools, inputs


def count_antigravity(path):
    lines = [json.loads(l) for l in open(path, encoding="utf8") if l.strip()]
    turns = [l for l in lines if l.get("type") == "PLANNER_RESPONSE"]
    models = sorted({t.get("model") for t in turns if t.get("model")})
    ctx = lambda t: t["input_tokens"] + t.get("cache_read_tokens", 0)
    first = ctx(turns[0])
    last = turns[-1]
    end = ctx(last) + last["output_tokens"]
    output = sum(t["output_tokens"] for t in turns)
    tools = sum(len(t.get("tool_calls") or []) for t in turns)
    inputs = {
        "input": sum(t["input_tokens"] for t in turns),
        "cache_write": 0,
        "cache_read": sum(t.get("cache_read_tokens", 0) for t in turns),
    }
    return models, first, end, output, len(turns), tools, inputs


root = sys.argv[1].rstrip("/\\")
for aid in sys.argv[2:]:
    claude_path = os.path.join(root, f"agent-{aid}.jsonl")
    agy_path = os.path.join(root, aid, ".system_generated", "logs", "transcript.jsonl")
    if os.path.exists(claude_path):
        models, start, end, output, turns, tools, inputs = count_claude(claude_path)
    elif os.path.exists(agy_path):
        models, start, end, output, turns, tools, inputs = count_antigravity(agy_path)
    else:
        raise FileNotFoundError(f"no transcript for {aid} under {root}")
    print(aid, models, "start", start, "end", end, "output", output, "turns", turns, "tools", tools)
    summed = inputs["input"] + inputs["cache_write"] + inputs["cache_read"]
    print(
        "  summed over turns: input", inputs["input"], "cache_write", inputs["cache_write"],
        "cache_read", inputs["cache_read"], "all input", summed, "output", output,
    )
