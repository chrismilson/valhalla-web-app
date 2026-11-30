import { describe, it, expect, vi, afterEach } from 'vitest';
import { forward_geocode, reverse_geocode } from './photon';

const feature = (
  over: Partial<{
    name: string;
    housenumber: string;
    street: string;
    osm_type: string;
  }> = {}
) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [13.393707, 52.51831] },
  properties: {
    osm_type: 'W',
    osm_id: 12345,
    osm_key: 'highway',
    osm_value: 'primary',
    type: 'street',
    name: 'Unter den Linden',
    city: 'Berlin',
    state: 'Berlin',
    country: 'Germany',
    ...over,
  },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('forward_geocode', () => {
  it('maps photon features to nominatim-shaped results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [feature()] }),
      })
    );

    const { data } = await forward_geocode('unter den linden');

    expect(fetch).toHaveBeenCalledWith(
      '/photon/api?q=unter+den+linden&limit=5&lang=en'
    );
    expect(data).toHaveLength(1);
    expect(data[0]).toEqual({
      display_name: 'Unter den Linden, Berlin, Berlin, Germany',
      osm_type: 'way',
      osm_id: 12345,
      lat: '52.51831',
      lon: '13.393707',
    });
  });

  it('composes display_name from housenumber + street when name is absent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            type: 'FeatureCollection',
            features: [
              feature({
                name: undefined,
                housenumber: '12',
                street: 'Main St',
              }),
            ],
          }),
      })
    );

    const { data } = await forward_geocode('12 main st');
    expect(data[0]!.display_name).toBe('12 Main St, Berlin, Berlin, Germany');
  });

  it('returns the no-result sentinel when photon returns no features', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [] }),
      })
    );

    const { data } = await forward_geocode('nowhere');
    expect(data).toHaveLength(1);
    expect(data[0]!.error).toBe('unable to geocode');
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500 })
    );

    await expect(forward_geocode('x')).rejects.toThrow(
      'Could not fetch resource'
    );
  });

  it('does not send location bias params when no bias is given', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [feature()] }),
      })
    );

    await forward_geocode('unter den linden');

    const url = vi.mocked(fetch).mock.calls[0]![0] as string;
    expect(url).toBe('/photon/api?q=unter+den+linden&limit=5&lang=en');
    expect(url).not.toContain('lat=');
    expect(url).not.toContain('lon=');
    expect(url).not.toContain('zoom=');
  });

  it('sends lat/lon bias params when provided', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [feature()] }),
      })
    );

    await forward_geocode('unter den linden', { lat: 52.52, lon: 13.405 });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('lat=52.52&lon=13.405')
    );
    const url = vi.mocked(fetch).mock.calls[0]![0] as string;
    expect(url).not.toContain('zoom=');
  });

  it('sends the zoom param when the bias includes one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [feature()] }),
      })
    );

    await forward_geocode('unter den linden', {
      lat: 52.52,
      lon: 13.405,
      zoom: 14,
    });

    expect(fetch).toHaveBeenCalledWith(
      '/photon/api?q=unter+den+linden&limit=5&lang=en&lat=52.52&lon=13.405&zoom=14'
    );
  });

  it('rounds a fractional zoom to an integer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [feature()] }),
      })
    );

    await forward_geocode('unter den linden', {
      lat: 52.52,
      lon: 13.405,
      zoom: 15.54,
    });

    expect(fetch).toHaveBeenCalledWith(
      '/photon/api?q=unter+den+linden&limit=5&lang=en&lat=52.52&lon=13.405&zoom=16'
    );
  });
});

describe('reverse_geocode', () => {
  it('queries /reverse with lon/lat and maps the feature', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [feature()] }),
      })
    );

    const { data } = await reverse_geocode(13.393707, 52.51831);

    expect(fetch).toHaveBeenCalledWith(
      '/photon/reverse?lon=13.393707&lat=52.51831'
    );
    expect(data[0]!.display_name).toBe(
      'Unter den Linden, Berlin, Berlin, Germany'
    );
    expect(data[0]!.osm_type).toBe('way');
  });

  it('returns the no-result sentinel when photon returns no features', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ type: 'FeatureCollection', features: [] }),
      })
    );

    const { data } = await reverse_geocode(0, 0);
    expect(data[0]!.error).toBe('unable to geocode');
  });
});
