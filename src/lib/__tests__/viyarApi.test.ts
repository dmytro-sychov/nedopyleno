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

  it('extracts Чистий розмір option from _source.options[]', () => {
    const withNetSize = {
      hits: {
        hits: [
          {
            _source: {
              product_code: '173677',
              product_title: 'Стільниця EGGER F676',
              price: 6873.72,
              options: [
                {
                  type: 'net_size',
                  expired_at: '2076-08-10T15:45:04.747716+00:00',
                  tooltip: {
                    title: 'Чистий розмір',
                    description: 'Сплачуйте не за весь лист матеріалу, а лише за потрібні деталі.',
                  },
                },
              ],
            },
          },
        ],
      },
    };
    const r1 = mapSearchPayloadToEnriched(withNetSize, '173677', 'city1', 'https://viyar.ua');
    expect(r1?.hasNetSize).toBe(true);
    expect(r1?.netSizeLabel).toBe('Чистий розмір');
    expect(r1?.netSizeTooltip).toContain('Чистий розмір');

    const withProdOrder = {
      hits: {
        hits: [
          {
            _source: {
              product_code: '13453',
              product_title: 'ДСП Egger U750',
              price: 5961.18,
              options: [
                {
                  type: 'production_orders',
                  expired_at: '2076-08-10T15:09:08.119766+00:00',
                  tooltip: {
                    title: 'Чистий розмір для виробничих замовлень',
                    description: 'Сплачуйте лише за потрібні деталі.',
                  },
                },
              ],
            },
          },
        ],
      },
    };
    const r2 = mapSearchPayloadToEnriched(withProdOrder, '13453', 'city1', 'https://viyar.ua');
    expect(r2?.hasNetSize).toBe(true);
    expect(r2?.netSizeLabel).toBe('Чистий розмір (виробн.)');

    const withoutOptions = {
      hits: {
        hits: [
          {
            _source: {
              product_code: '183868',
              product_title: 'ДСП Egger F637',
              price: 6742.08,
              options: [],
            },
          },
        ],
      },
    };
    const r3 = mapSearchPayloadToEnriched(withoutOptions, '183868', 'city1', 'https://viyar.ua');
    expect(r3?.hasNetSize).toBe(false);
    expect(r3?.netSizeLabel).toBeNull();
  });
});
