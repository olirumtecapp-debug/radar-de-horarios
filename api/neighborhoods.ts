type VercelRequest = any;
type VercelResponse = any;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const city = String(req.query?.city || '').trim();
  const uf = String(req.query?.uf || '').trim();
  const q = String(req.query?.q || '').trim();

  if (!city) {
    return res.status(200).json({ neighborhoods: [] });
  }

  const found = new Set<string>();

  try {
    // 1) Busca direta no Nominatim pelo termo digitado + cidade/UF (funciona para qualquer bairro do Brasil)
    const searchQuery = q ? `${q}, ${city}${uf ? `, ${uf}` : ''}, Brasil` : `${city}${uf ? `, ${uf}` : ''}, Brasil`;
    const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&addressdetails=1&limit=12`;
    const nomRes = await fetch(nomUrl, {
      headers: { 'User-Agent': 'TurnoCerto-Radar/1.0 (https://appturnocerto.vercel.app)' },
    });

    if (nomRes.ok) {
      const arr = (await nomRes.json()) as Array<{
        display_name?: string;
        name?: string;
        address?: Record<string, string>;
      }>;

      for (const item of arr) {
        const addr = item.address || {};
        const candidates = [
          addr.suburb,
          addr.neighbourhood,
          addr.quarter,
          addr.city_district,
          addr.village,
          item.name,
        ];
        for (const c of candidates) {
          if (c && c.trim().length >= 2 && c.toLowerCase() !== city.toLowerCase()) {
            found.add(c.trim());
          }
        }
      }
    }

    // 2) Se ainda tiver poucos resultados e não houver filtro curto, busca bairros reais da cidade via Overpass (place=suburb|neighbourhood|quarter)
    if (found.size < 8 && !q) {
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(`${city}${uf ? `, ${uf}` : ''}, Brasil`)}&format=json&limit=1`,
        { headers: { 'User-Agent': 'TurnoCerto-Radar/1.0 (https://appturnocerto.vercel.app)' } }
      );
      if (geoRes.ok) {
        const geo = await geoRes.json();
        const lat = geo?.[0]?.lat;
        const lon = geo?.[0]?.lon;
        if (lat && lon) {
          const ovQuery = `[out:json][timeout:8];node(around:12000,${lat},${lon})[place~"suburb|neighbourhood|quarter"];out tags 80;`;
          const ovRes = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(ovQuery)}`,
          });
          if (ovRes.ok) {
            const ovData = await ovRes.json();
            for (const el of ovData?.elements || []) {
              const name = el?.tags?.name;
              if (name && name.toLowerCase() !== city.toLowerCase()) {
                found.add(String(name).trim());
              }
            }
          }
        }
      }
    }
  } catch {
    // retorna o que conseguiu
  }

  const list = Array.from(found).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json({ neighborhoods: list });
}
