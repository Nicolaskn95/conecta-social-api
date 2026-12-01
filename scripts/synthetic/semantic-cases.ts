import { digest, generate, Lot, Reference, Rows, tables } from './generate';

const cases = [
  {
    type: 'WHEELCHAIR',
    attribute: 'seat_width_cm',
    measure: 44,
    description:
      'Equipamento com rodas e assento para se deslocar dentro de casa.',
  },
  {
    type: 'SNEAKERS',
    attribute: 'shoe_size_br',
    measure: 38,
    description: 'Calçado de corrida para praticar exercícios na escola.',
  },
] as const;

export function generateSemanticCases(
  params: Parameters<typeof generate>[0]
): Lot {
  const lot = generate({ ...params, profile: 'small' });
  const rows: Rows = {
    ...lot.rows,
    needs: [],
    donations: [],
    donations_to_family: [],
  };
  const at = params.cutoff;
  const id = (key: string) => {
    const value = digest([params.batch, 'semantic-cases-v1', key]);
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-8${value.slice(17, 20)}-${value.slice(20, 32)}`;
  };
  const references: Reference[] = [];
  for (const [index, example] of cases.entries()) {
    const type = rows.item_types.find((item) => item.code === example.type)!;
    const specifications = { [example.attribute]: example.measure };
    const donation = {
      id: id(example.type),
      category_id: type.category_id,
      item_type_id: type.id,
      name: type.name,
      initial_quantity: 1,
      current_quantity: 1,
      active: true,
      available: true,
      specifications,
      created_at: at,
      updated_at: at,
    };
    rows.donations.push(donation);
    const need = {
      id_family: rows.families[index].id,
      id_beneficiary: null,
      created_by: null,
      item_type_id: null,
      requested_quantity: 1,
      version: 0,
      status: 'OPEN',
      description: example.description,
      specifications,
      created_at: at,
      updated_at: at,
    };
    const relevant = id(example.type + ':relevant');
    const wrong = id(example.type + ':wrong');
    const closed = id(example.type + ':closed');
    rows.needs.push(
      { ...need, id: relevant },
      {
        ...need,
        id: wrong,
        specifications: { [example.attribute]: example.measure + 2 },
      },
      { ...need, id: closed, status: 'CLOSED' }
    );
    references.push({
      donation_id: donation.id,
      type: example.type,
      status: 'OK',
      rules_status: 'NO_MATCHES',
      relevant: [relevant],
      incompatible: [wrong, closed],
    });
  }

  rows.needs.push({
    ...rows.needs[0],
    id: id('unrelated'),
    description: 'Materiais para consertar o telhado.',
    specifications: null,
  });
  const content = { rows, references, restocked: [] };
  return {
    ...content,
    manifest: {
      ...lot.manifest,
      counts: Object.fromEntries(
        tables.map((table) => [table, rows[table].length])
      ),
      references: references.length,
      searchable_floor: 0,
      signature: digest({ rows, restocked: [], references }),
    },
  };
}
