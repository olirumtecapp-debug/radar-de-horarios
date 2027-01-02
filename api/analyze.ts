type VercelRequest = any;
type VercelResponse = any;

interface RealPolesCounts {
  hospitals: number;
  commerce: number;
  nightlife: number;
  education: number;
  transit: number;
  sampleNames: string[];
}

async function geocodeLocation(query: string): Promise<{ lat: number; lon: number; name: string } | null> {
  // 1) Tenta Nominatim (pega bairros específicos como "Baeta Neves, São Bernardo")
  try {
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query + ', Brasil')}&format=json&limit=1`,
      { headers: { 'User-Agent': 'TurnoCerto-Radar/1.0 (https://appturnocerto.vercel.app)' } }
    );
    if (nomRes.ok) {
      const arr = await nomRes.json();
      if (arr?.[0]?.lat && arr?.[0]?.lon) {
        return {
          lat: Number(arr[0].lat),
          lon: Number(arr[0].lon),
          name: String(arr[0].display_name || query).split(',')[0].trim(),
        };
      }
    }
  } catch {
    // fallback
  }

  // 2) Fallback Open-Meteo geocoding (cidade)
  try {
    const cityPart = query.split(',')[0].split('-')[0].trim();
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityPart)}&count=1&language=pt&format=json`
    );
    if (geoRes.ok) {
      const geo = await geoRes.json();
      const loc = geo?.results?.[0];
      if (loc) return { lat: loc.latitude, lon: loc.longitude, name: loc.name };
    }
  } catch {
    // ignore
  }
  return null;
}

async function fetchWeather(lat: number, lon: number, labelName: string) {
  const rainByHour: Record<number, { rainMm: number; temp: number }> = {};
  try {
    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation,temperature_2m&forecast_days=1&timezone=America%2FSao_Paulo`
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
        ? `Chuva prevista hoje em ${labelName} (${rainyHours}h com precipitação, pico ${maxRain.toFixed(1)} mm/h) — tende a elevar chamados.`
        : `Tempo firme hoje em ${labelName} — demanda segue o ritmo normal da região.`;
    return { rainByHour, weatherSummary };
  } catch {
    return { rainByHour, weatherSummary: undefined };
  }
}

async function fetchRealPoles(lat: number, lon: number): Promise<RealPolesCounts | null> {
  const q = `[out:json][timeout:6];node(around:1800,${lat},${lon})[~"^(amenity|shop)$"~"^(hospital|clinic|restaurant|bar|pub|nightclub|school|university|college|bus_station|mall|supermarket|department_store)$"];out tags 80;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(q)}`,
      });
      if (!res.ok) continue;
      const data = await res.json();
      const elements: any[] = data?.elements ?? [];

      const counts: RealPolesCounts = {
        hospitals: 0,
        commerce: 0,
        nightlife: 0,
        education: 0,
        transit: 0,
        sampleNames: [],
      };
      const names = new Set<string>();

      for (const el of elements) {
        const tags = el.tags || {};
        const amenity = String(tags.amenity || '');
        const shop = String(tags.shop || '');
        const name = tags.name ? String(tags.name).trim() : '';

        if (/hospital|clinic/.test(amenity)) counts.hospitals++;
        else if (/mall|supermarket|department_store/.test(shop)) counts.commerce++;
        else if (/bar|pub|restaurant|nightclub/.test(amenity)) counts.nightlife++;
        else if (/school|university|college/.test(amenity)) counts.education++;
        else if (/bus_station/.test(amenity)) counts.transit++;

        if (name && names.size < 6) names.add(name);
      }
      counts.sampleNames = Array.from(names);
      return counts;
    } catch {
      // tenta próximo espelho
    }
  }
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { city, neighborhoods = [], scenario, lowDemandSeason, localEvent, periodLabel } = body || {};
    if (!city) return res.status(400).json({ error: 'Região obrigatória' });

    const queryText = neighborhoods.length > 0 ? `${neighborhoods[0]}, ${city}` : city;
    const geo = await geocodeLocation(queryText);

    let rainByHour: Record<number, { rainMm: number; temp: number }> = {};
    let weatherSummary: string | undefined;
    let realPoles: RealPolesCounts | null = null;

    if (geo) {
      const [wx, poles] = await Promise.all([
        fetchWeather(geo.lat, geo.lon, geo.name),
        fetchRealPoles(geo.lat, geo.lon),
      ]);
      rainByHour = wx.rainByHour;
      weatherSummary = wx.weatherSummary;
      realPoles = poles;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      // Retorna os dados reais coletados (clima + polos OSM) para o motor local calcular sem erro.
      return res.status(200).json({
        mode: 'context_only',
        rainByHour,
        weatherSummary,
        realPoles,
      });
    }

    const prompt = `Você é um estrategista de mobilidade para motoristas de aplicativo no Brasil (99/Uber).
Analise a região abaixo com base nos polos reais mapeados e retorne APENAS um JSON válido (sem markdown).

Região consultada: ${city}
Bairros: ${neighborhoods.join(', ') || city}
Período do calendário: ${periodLabel || 'Atual'}
Cenário do dia: ${scenario}
Baixa demanda (entressafra/pós-festas): ${lowDemandSeason ? 'SIM' : 'NÃO'}
Evento/Observação local: ${localEvent || 'Nenhum'}
Clima hoje: ${weatherSummary || 'Não informado'}
Polos reais encontrados no OpenStreetMap (raio 2km): ${JSON.stringify(realPoles)}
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
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
        }),
      }
    );

    if (!aiRes.ok) {
      return res.status(200).json({ mode: 'context_only', rainByHour, weatherSummary, realPoles });
    }
    const aiJson = await aiRes.json();
    const text = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return res.status(200).json({ mode: 'context_only', rainByHour, weatherSummary, realPoles });
    }

    const parsed = JSON.parse(text);
    return res.status(200).json({
      mode: 'full',
      city,
      neighborhoods,
      scenario,
      lowDemandSeason: Boolean(lowDemandSeason),
      periodLabel,
      realPoles,
      source: 'ia_gemini',
      weatherSummary,
      generatedAt: new Date().toISOString(),
      ...parsed,
    });
  } catch {
    return res.status(204).end();
  }
}
