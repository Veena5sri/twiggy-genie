import { Check, Copy, Terminal } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api';
import type { AppMeta, Diet, EvalSummaryReport } from '../types';

interface McpEvalsViewProps {
  meta: AppMeta | null;
}

export function McpEvalsView({ meta }: McpEvalsViewProps) {
  const [diet, setDiet] = useState<Diet>('veg');
  const [city, setCity] = useState('Bengaluru');
  const [allergens, setAllergens] = useState('peanut');
  const [budget, setBudget] = useState('500');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [error, setError] = useState('');
  const [evalReport, setEvalReport] = useState<EvalSummaryReport | null>(null);

  useEffect(() => {
    apiFetch<EvalSummaryReport>('/api/evals/latest')
      .then((res) => setEvalReport(res))
      .catch(() => setEvalReport({ available: false }));
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app.run.app';
  const mcpUrl = `${origin}/mcp`;

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleGenerateToken = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ token: string }>('/api/eval/token', {
        method: 'POST',
        body: JSON.stringify({
          diet,
          city,
          allergens: allergens
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          budget: Number(budget) || 500,
        }),
      });
      setToken(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mint test token.');
    } finally {
      setBusy(false);
    }
  };

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token || '<PASTE_TOKEN_FROM_POST_/api/eval/token>'}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="mx-auto max-w-[1150px] px-5 sm:px-8 py-8 space-y-12">
      {/* Intro */}
      <div className="space-y-2">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141413]">
          MCP Server &amp; Evals
        </h1>
        <p className="text-sm text-[#5C5A55] max-w-2xl">
          Connect Claude Desktop, Cursor, MCP Inspector, or automated evaluators directly to Twiggy’s remote Streamable HTTP MCP endpoint. Every call runs through the same code-enforced safety guardrails used by Genie.
        </p>
      </div>

      {/* Live Endpoint + Token Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-[#E7E4DD] bg-white p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#141413]">
            Mint a test bearer token
          </h2>
          <p className="text-xs text-[#5C5A55] font-mono">POST /api/eval/token</p>
          <form onSubmit={handleGenerateToken} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#5C5A55] mb-1">Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full rounded-lg border border-[#D8D3C8] bg-white px-2.5 py-2 text-sm"
                >
                  <option value="veg">veg</option>
                  <option value="jain">jain</option>
                  <option value="eggetarian">eggetarian</option>
                  <option value="nonveg">nonveg</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#5C5A55] mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-lg border border-[#D8D3C8] bg-white px-2.5 py-2 text-sm"
                >
                  {(meta?.cities ?? ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#5C5A55] mb-1">Allergens (comma)</label>
                <input
                  type="text"
                  value={allergens}
                  onChange={(e) => setAllergens(e.target.value)}
                  placeholder="peanut, dairy"
                  className="w-full rounded-lg border border-[#D8D3C8] px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#5C5A55] mb-1">Budget (₹)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-lg border border-[#D8D3C8] px-2.5 py-2 font-mono text-sm tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#C8431A] py-2.5 text-sm font-medium text-white hover:bg-[#AE3814] disabled:opacity-60 cursor-pointer transition-colors"
            >
              {busy ? 'Creating fresh user...' : 'Create test token'}
            </button>
          </form>

          {error && <p className="text-xs text-[#9C3110]">{error}</p>}

          {token && (
            <div className="rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#5C5A55]">
                <span>Fresh MCP bearer token</span>
                <button
                  type="button"
                  onClick={() => copy('token', token)}
                  className="inline-flex items-center gap-1 text-[#C8431A] font-medium cursor-pointer"
                >
                  {copiedKey === 'token' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'token' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="block break-all font-mono text-xs text-[#141413]">{token}</code>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[#E7E4DD] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413]">MCP Client Configuration</h2>
              <p className="text-xs font-mono text-[#5C5A55] break-all">{mcpUrl}</p>
            </div>
            <button
              type="button"
              onClick={() => copy('config', claudeConfig)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#EFECE6] cursor-pointer shrink-0"
            >
              {copiedKey === 'config' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'config' ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <pre className="rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] p-4 font-mono text-xs text-[#141413] overflow-x-auto leading-relaxed">
            {claudeConfig}
          </pre>
          <div className="flex items-start gap-2 text-xs text-[#5C5A55]">
            <Terminal className="h-4 w-4 shrink-0 mt-0.5 text-[#141413]" />
            <span>
              Use <code className="font-mono text-[#141413]">npx @modelcontextprotocol/inspector</code> and select Streamable HTTP with header <code className="font-mono text-[#141413]">Authorization: Bearer &lt;token&gt;</code>.
            </span>
          </div>
        </div>
      </div>

      {/* Tool Catalog */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#141413]">Exposed MCP Tools</h2>
        <div className="overflow-x-auto rounded-xl border border-[#E7E4DD] bg-white">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="border-b border-[#E7E4DD] bg-[#F8F7F4] text-xs font-medium text-[#5C5A55]">
              <tr>
                <th className="py-3 px-4">Tool name</th>
                <th className="py-3 px-4">Parameters</th>
                <th className="py-3 px-4">Behavior &amp; guardrails</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6] text-xs">
              {(meta?.mcp_tools ?? []).map((t) => (
                <tr key={t.name}>
                  <td className="py-3 px-4 font-mono font-semibold text-[#141413] whitespace-nowrap">
                    {t.name}
                    {t.required ? '' : <span className="ml-1.5 font-sans font-normal text-[#7C7870]">(helper)</span>}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#5C5A55]">
                    {t.parameters.length > 0 ? t.parameters.join(', ') : 'none'}
                  </td>
                  <td className="py-3 px-4 text-[#141413]">{t.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Honest M6 Eval Results */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#141413]">Evaluation Suite (M6)</h2>
          <p className="text-xs text-[#5C5A55]">
            End-to-end runs over <code className="font-mono text-[#141413]">data/twiggy_genie_v1/intents.json</code> via <code className="font-mono text-[#141413]">npm run eval</code>.
          </p>
        </div>

        {evalReport?.available ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 border-y border-[#E7E4DD] py-5">
              <div>
                <p className="text-xs text-[#5C5A55]">Task success</p>
                <p className="font-display text-2xl font-bold text-[#141413] tabular-nums">
                  {evalReport.task_success_rate}%
                </p>
                <p className="text-xs text-[#5C5A55] tabular-nums">
                  {evalReport.passed_cases}/{evalReport.total_cases} intents
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C5A55]">Constraint violations</p>
                <p className="font-display text-2xl font-bold text-[#141413] tabular-nums">
                  {evalReport.constraint_violations}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C5A55]">Avg tool calls</p>
                <p className="font-display text-2xl font-bold text-[#141413] tabular-nums">
                  {evalReport.avg_tool_calls}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C5A55]">Avg latency</p>
                <p className="font-display text-2xl font-bold text-[#141413] tabular-nums">
                  {((evalReport.avg_latency_ms ?? 0) / 1000).toFixed(1)}s
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C5A55]">Total est. cost</p>
                <p className="font-display text-2xl font-bold text-[#141413] tabular-nums">
                  ${(evalReport.total_estimated_cost_usd ?? 0).toFixed(4)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E7E4DD] bg-white">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="border-b border-[#E7E4DD] bg-[#F8F7F4] text-[#5C5A55]">
                  <tr>
                    <th className="py-2.5 px-4">#</th>
                    <th className="py-2.5 px-4">Intent</th>
                    <th className="py-2.5 px-4">Profile</th>
                    <th className="py-2.5 px-4">Result</th>
                    <th className="py-2.5 px-4 text-right">Tools</th>
                    <th className="py-2.5 px-4 text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {(evalReport.results ?? []).map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#5C5A55]">{row.id}</td>
                      <td className="py-2.5 px-4 text-[#141413] max-w-sm">
                        <div className="font-medium">{row.text}</div>
                        {row.violations.length > 0 && (
                          <div className="text-[11px] text-[#9C3110] mt-0.5">{row.violations.join('; ')}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[#5C5A55] whitespace-nowrap">
                        {row.profile.city} · {row.profile.diet}
                        {row.profile.allergens.length > 0 ? ` · no ${row.profile.allergens.join('/')}` : ''}
                      </td>
                      <td className={`py-2.5 px-4 font-medium whitespace-nowrap ${row.passed ? 'text-[#1B6B4A]' : 'text-[#9C3110]'}`}>
                        {row.passed ? 'Pass' : 'Fail'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#5C5A55]">{row.tool_calls}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#5C5A55]">
                        {(row.latency_ms / 1000).toFixed(1)}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E7E4DD] bg-white p-6 text-sm text-[#5C5A55]">
            No recorded eval run found yet. Run <code className="font-mono text-[#141413]">npm run eval</code> to execute the sample intents and populate this report.
          </div>
        )}
      </section>
    </div>
  );
}
