import { describe, expect, it } from 'vitest';
import { mapSearchPayloadToEnriched } from '../viyarApi';

describe('viyarApi response unwrapping', () => {
  it('unwraps Elasticsearch /apiNew/catalog/search _source and marks exact match', () => {
    const catalogPayload = {
      took: 6,
      timed_out: false,
      hits: {
        total: { value: 1, relation: 'eq' },
        hits: [
          {
            _index: 'products_uk_20261209_110937',
            _id: '67322683b655f8e7ba960242',
            _source: {
              product_id: '67322683b655f8e7ba960242',
              product_code: '38468',
              slug: 'ugolok_mebelnyy_dvoynoy_belyy_z_02_maxi',
              product_title: 'Куточок меблевий подвійний S-02 MAXI, білий',
              price: 15.12,
              oldprice: null,
              currency: 'UAH',
              base_measure: { external_oid: '67322c82b655f8e7ba9a6f96', name: 'шт' },
              preview_path:
                'https://viyarua-www-prod.s3.eu-central-1.amazonaws.com/hardware/ph38468_RvdXm_67322683b655f8e7ba960242.jpg',
              preview_path_old: 'https://viyar.ua/upload/photos/ph38468_RvdXm.jpg',
              availability_status_type: 'in_stock',
              brand: 'Aluprofil',
              attributes: [
                { characteristic_name: 'Довжина, мм', characteristic_value: '2800' },
                { characteristic_name: 'Ширина, мм', characteristic_value: '2070' },
                { characteristic_name: 'Площа м кв', characteristic_value: '5.796' },
              ],
            },
          },
        ],
      },
    };

    const result = mapSearchPayloadToEnriched(
      catalogPayload,
      '38468',
      '67d2fa32a2f1420664e13d8b',
      'https://viyar.ua/ua/search?page=1&q=38468',
    );

    expect(result).not.toBeNull();
    expect(result?.matchStatus).toBe('exact');
    expect(result?.fullLengthMm).toBe(2800);
    expect(result?.fullWidthMm).toBe(2070);
    expect(result?.fullAreaSqm).toBe(5.796);
    expect(result?.title).toBe('Куточок меблевий подвійний S-02 MAXI, білий');
    expect(result?.price).toBe(15.12);
    expect(result?.measure).toBe('шт');
    expect(result?.productUrl).toBe(
      'https://viyar.ua/ua/catalog/ugolok_mebelnyy_dvoynoy_belyy_z_02_maxi/',
    );
    expect(result?.images).toEqual([
      'https://viyarua-www-prod.s3.eu-central-1.amazonaws.com/hardware/ph38468_RvdXm_67322683b655f8e7ba960242.jpg',
      'https://viyar.ua/upload/photos/ph38468_RvdXm.jpg',
    ]);
    expect(result?.brand).toBe('Aluprofil');
  });

  it('flattens /apiNew/multisearch/search results[].items[][] and detects exact vs fuzzy', () => {
    const multisearchPayload = {
      query: '38468',
      total: 1,
      results: [
        {
          category: { id: '3312', name: 'Монтажні куточки та пластини', count: 1 },
          items: [
            [
              {
                id: '38468',
                brand: 'Aluprofil',
                name: 'Куточок меблевий подвійний S-02 MAXI, білий',
                url: 'https://viyar.ua/ua/catalog/ugolok_mebelnyy_dvoynoy_belyy_z_02_maxi/',
                price: 15.18,
                picture: 'https://viyar.ua/ua/upload/resize_cache/photos/300_300_1/ph38468_RvdXm.jpg',
                currency: 'грн',
                presence: 'В наявності',
              },
            ],
          ],
        },
      ],
    };

    const exact = mapSearchPayloadToEnriched(
      multisearchPayload,
      '38468',
      '67d2fa32a2f1420664e13d8b',
      'https://viyar.ua/ua/search?page=1&q=38468',
    );
    expect(exact?.matchStatus).toBe('exact');
    expect(exact?.currency).toBe('UAH');
    expect(exact?.images).toEqual([
      'https://viyar.ua/ua/upload/resize_cache/photos/300_300_1/ph38468_RvdXm.jpg',
    ]);
    expect(exact?.availability).toBe('В наявності');

    const fuzzy = mapSearchPayloadToEnriched(
      multisearchPayload,
      '99999',
      '67d2fa32a2f1420664e13d8b',
      'https://viyar.ua/ua/search?page=1&q=99999',
    );
    expect(fuzzy?.matchStatus).toBe('fuzzy');
  });
});
