export interface BrazilState {
  id: number;
  sigla: string;
  nome: string;
}

export interface BrazilCity {
  id: number;
  nome: string;
}

const STATES_CACHE_KEY = 'tc_ibge_states_v1';
const CITIES_CACHE_PREFIX = 'tc_ibge_cities_v1_';

export async function fetchBrazilStates(): Promise<BrazilState[]> {
  try {
    const cached = localStorage.getItem(STATES_CACHE_KEY);
    if (cached) return JSON.parse(cached) as BrazilState[];
  } catch {
    // ignore
  }
  const res = await fetch(
    'https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome'
  );
  if (!res.ok) return [];
  const data = (await res.json()) as BrazilState[];
  try {
    localStorage.setItem(STATES_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
  return data;
}

export async function fetchCitiesByState(uf: string): Promise<BrazilCity[]> {
  if (!uf) return [];
  const key = `${CITIES_CACHE_PREFIX}${uf}`;
  try {
    const cached = localStorage.getItem(key);
    if (cached) return JSON.parse(cached) as BrazilCity[];
  } catch {
    // ignore
  }
  const res = await fetch(
    `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${encodeURIComponent(uf)}/municipios?orderBy=nome`
  );
  if (!res.ok) return [];
  const raw = (await res.json()) as Array<{ id: number; nome: string }>;
  const data = raw.map((c) => ({ id: c.id, nome: c.nome }));
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
  return data;
}

export async function fetchDistrictsAndNeighborhoods(
  cityId: number | null,
  cityName: string,
  uf: string,
  query = ''
): Promise<string[]> {
  const results = new Set<string>();

  if (cityId) {
    try {
      const [distRes, subRes] = await Promise.all([
        fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${cityId}/distritos`),
        fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${cityId}/subdistritos`),
      ]);
      if (distRes.ok) {
        const dists = (await distRes.json()) as Array<{ nome: string }>;
        dists.forEach((d) => {
          if (d.nome && d.nome.toLowerCase() !== cityName.toLowerCase()) results.add(d.nome);
        });
      }
      if (subRes.ok) {
        const subs = (await subRes.json()) as Array<{ nome: string }>;
        subs.forEach((s) => {
          if (s.nome && s.nome.toLowerCase() !== cityName.toLowerCase()) results.add(s.nome);
        });
      }
    } catch {
      // ignore
    }
  }

  if (query.trim().length >= 2 && cityName) {
    try {
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
          `${query.trim()}, ${cityName}, ${uf}, Brasil`
        )}&format=json&addressdetails=1&limit=6`
      );
      if (nomRes.ok) {
        const arr = (await nomRes.json()) as Array<{
          display_name?: string;
          address?: { suburb?: string; neighbourhood?: string; city_district?: string; quarter?: string };
        }>;
        for (const item of arr) {
          const addr = item.address || {};
          const candidate = addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district;
          if (candidate && candidate.toLowerCase() !== cityName.toLowerCase()) {
            results.add(candidate);
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return Array.from(results).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
