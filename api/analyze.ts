type VercelRequest = any;
type VercelResponse = any;

async function fetchWeather(city: string) {
  const rainByHour: Record<number, { rainMm: number; temp: number }> = {};
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city.split('-')[0].trim())}&count=1&language=pt&format=json`
    );
    if (!geoRes.ok) return { rainByHour, weatherSummary: undefined };
    const geo = await geoRes.json();
    const loc = geo?.results?.[0];
    if (!loc) return { rainByHour, weatherSummary: undefined };

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&hourly=precipitation,temperature_2m&forecast_days=1&timezone=America%2FSao_Paulo`
    );
    if (!wxRes.ok) return { rainByHour, weatherSummary: undefined };
    const wx = await wxRes.json();
    const times: string[] = wx?.hourly?.time ?? [];
    const precs: number[] = wx?.hourly?.precipitation ?? [];
    const temps: number[] = wx?.hourly?.temperature_2m ?? [];

    let rainyHours = 0;
    let maxRain = 0;
    times.forEach((t, idx) => {
      const hour = Number(t.slice(11, 13));
      const rainMm = Number(precs[idx] ?? 0);
      const temp = Number(temps[idx] ?? 24);
      rainByHour[hour] = { rainMm, temp };
      if (rainMm >= 0.4) rainyHours++;
      if (rainMm > maxRain) maxRain = rainMm;
    });

    const weatherSummary =
      rainyHours > 0
        ? `Previsão de chuva hoje em ${loc.name} (${rainyHours}h com precipitação, pico ${maxRain.toFixed(1)} mm/h) — tende a elevar chamados.`
        : `Tempo firme previsto em ${loc.name} hoje — demanda segue padrão normal dos horários.`;
    return { rainByHour, weatherSummary };
  } catch {
    return { rainByHour, weatherSummary: undefined };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    // Sem chave configurada no servidor: sinaliza para o frontend usar o motor local sem erro.
    return res.status(204).end();
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { city, neighborhoods = [], scenario, lowDemandSeason, localEvent } = body || {};
    if (!city) return res.status(400).json({ error: 'Cidade obrigatória' });

    const { rainByHour, weatherSummary } = await fetchWeather(city);

    const prompt = `Você é um estrategista de mobilidade para motoristas de aplicativo no Brasil (99/Uber).
Analise a região abaixo e retorne APENAS um JSON válido (sem markdown).

Cidade/Região: ${city}
Bairros: ${neighborhoods.join(', ') || 'Centro'}
Cenário do dia: ${scenario}
Período de baixa demanda (entressafra/semana fraca): ${lowDemandSeason ? 'SIM - seja mais conservador nos horários fracos e foque em economia de combustível' : 'NÃO'}
Evento/Observação local: ${localEvent || 'Nenhum'}
Clima hoje: ${weatherSummary || 'Não informado'}
Chuva por hora (mm): ${JSON.stringify(rainByHour)}

Formato JSON obrigatório:
{
  "goldenSummary": "Resumo direto em 1 frase",
  "windows": [
    { "range": "06h–09h", "level": "alta|moderada|baixa", "reason": "...", "positioningTip": "..." },
    { "range": "10h–16h", "level": "alta|moderada|baixa", "reason": "...", "positioningTip": "..." },
    { "range": "17h–22h", "level": "alta|moderada|baixa", "reason": "...", "positioningTip": "..." },
    { "range": "23h–04h", "level": "alta|moderada|baixa", "reason": "...", "positioningTip": "..." }
  ],
  "hourly": [
    { "hour": 0, "label": "00h", "level": "baixa", "score": 25, "reason": "...", "tip": "..." }
  ],
  "neighborhoodInsights": [
    { "neighborhood": "Nome", "bestPeriod": "Manhã / Tarde", "profile": "...", "tip": "..." }
  ]
}
O array "hourly" DEVE conter exatamente 24 objetos (hour 0 até 23).`;

    const aiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.35 },
        }),
      }
    );

    if (!aiRes.ok) return res.status(204).end();
    const aiJson = await aiRes.json();
    const text = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return res.status(204).end();

    const parsed = JSON.parse(text);
    return res.status(200).json({
      city,
      neighborhoods,
      scenario,
      lowDemandSeason: Boolean(lowDemandSeason),
      source: 'ia_gemini',
      weatherSummary,
      generatedAt: new Date().toISOString(),
      ...parsed,
    });
  } catch {
    return res.status(204).end();
  }
}
