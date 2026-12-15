import type {JobConfig} from './job.js';

export const MASK = '••••••••';

export function maskConfig(config: JobConfig): JobConfig {
  const url = new URL(config.url);
  for (const key of new Set(url.searchParams.keys())) url.searchParams.set(key, MASK);
  url.hash = '';
  return {...config, url: url.toString(), headers: config.headers.map(p => ({...p, value: MASK})),
    query: config.query.map(p => ({...p, value: MASK})), body: config.body ? MASK : ''};
}

// Masked values are references to the existing job, never credentials supplied by the client.
export function restoreConfig(input: JobConfig, previous?: JobConfig): JobConfig {
  const restorePairs = (pairs: JobConfig['headers'], old: JobConfig['headers'] = []) => pairs.map((p, i) => {
    if (p.value !== MASK) return p;
    const source = old[i]?.key === p.key ? old[i] : old.find(item => item.key === p.key);
    if (!source) throw new Error('Informe novamente o valor do campo alterado.');
    return {...p, value: source.value};
  });
  const url = new URL(input.url);
  const oldUrl = previous ? new URL(previous.url) : null;
  for (const key of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(key);
    const oldValues = oldUrl?.searchParams.getAll(key) ?? [];
    if (values.includes(MASK)) {
      if (!oldUrl || url.origin !== oldUrl.origin || url.pathname !== oldUrl.pathname || !oldValues.length)
        throw new Error('Informe novamente os parâmetros da URL alterada.');
      url.searchParams.delete(key);
      for (const value of oldValues) url.searchParams.append(key, value);
    }
  }
  if (input.body === MASK && !previous) throw new Error('Informe o body da requisição.');
  return {...input, url: url.toString(), headers: restorePairs(input.headers, previous?.headers),
    query: restorePairs(input.query, previous?.query), body: input.body === MASK ? previous!.body : input.body};
}

export function redactResponse(text: string, config: JobConfig): string {
  const secrets = [...config.headers.map(p => p.value), ...config.query.map(p => p.value),
    ...new URL(config.url).searchParams.values(), config.body].filter(v => v.length >= 3);
  try {
    const collect = (value: unknown): void => {
      if (typeof value === 'string' && value.length >= 3) secrets.push(value);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    if (config.bodyType === 'json') collect(JSON.parse(config.body));
    if (config.bodyType === 'form') secrets.push(...new URLSearchParams(config.body).values());
  } catch { /* Non-JSON body is already included above. */ }
  let result = text;
  for (const secret of secrets.filter(v => v.length >= 3).sort((a,b) => b.length-a.length)) {
    for (const value of new Set([secret, encodeURIComponent(secret), JSON.stringify(secret).slice(1,-1)]))
      result = result.split(value).join(MASK);
  }
  result = result.replace(/("(?:password|token|access_token|refresh_token|secret|authorization|api[_-]?key|cookie|set-cookie)"\s*:\s*)"(?:\\.|[^"\\])*"/gi, `$1"${MASK}"`)
    .replace(/\bBearer\s+[\w.\-+/=]+/gi, `Bearer ${MASK}`);
  return new TextDecoder().decode(Buffer.from(result).subarray(0, 16384), {stream: true});
}
