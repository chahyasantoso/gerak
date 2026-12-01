# usage: python count.py <subagents folder> <agent id> [<agent id> ...]
# Prints, per agent: model, effort, context at the first and last turn (the "end" figure the jar measure used),
# total output tokens, turns and tool calls.
import json, sys

root = sys.argv[1].rstrip('/\\') + '/'
for aid in sys.argv[2:]:
    lines = [json.loads(l) for l in open(root + f'agent-{aid}.jsonl', encoding='utf8') if l.strip()]
    models = {l['message'].get('model') for l in lines if l.get('type') == 'assistant'}
    msgs, order = {}, []
    for l in lines:
        if l.get('type') != 'assistant':
            continue
        m = l['message']
        i = m['id']
        if i not in msgs:
            msgs[i] = {'u': m['usage'], 'tools': 0}
            order.append(i)
        msgs[i]['u'] = m['usage']
        msgs[i]['tools'] += sum(1 for c in m['content'] if c['type'] == 'tool_use')
    total = lambda u: u['input_tokens'] + u['cache_creation_input_tokens'] + u['cache_read_input_tokens']
    ctx = lambda u: total(u['iterations'][0]) if len(u.get('iterations') or []) > 1 else total(u)
    first = ctx(msgs[order[0]]['u'])
    last = msgs[order[-1]]['u']
    output = sum(msgs[i]['u']['output_tokens'] for i in order)
    tools = sum(msgs[i]['tools'] for i in order)
    print(aid, sorted(m for m in models if m), 'start', first, 'end', ctx(last) + last['output_tokens'],
          'output', output, 'turns', len(order), 'tools', tools)
