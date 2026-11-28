import { adminMenuSchema, menuSchema } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { BELLA_RESTO, sessionToken, testSetup } from '../test-fixtures';

/** Ordre de la carte et mise en avant (lot 27) : `menu.manage` ; pause : `menu.pause`. */
async function as(email: string) {
  return {
    Authorization: `Bearer ${await sessionToken(email)}`,
    'Content-Type': 'application/json',
  };
}

const put = async (setup: ReturnType<typeof testSetup>, email: string, overrides: unknown[]) =>
  setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}/menu/overrides`, {
    method: 'PUT',
    headers: await as(email),
    body: JSON.stringify({ overrides }),
  });

const publicMenu = async (setup: ReturnType<typeof testSetup>) =>
  menuSchema.parse(
    await (await setup.app.request(`/v1/tenants/bella/restaurants/${BELLA_RESTO}/menu`)).json(),
  );

describe('ordre de la carte (lot 27)', () => {
  it('l’application suit l’ordre des catégories et des produits réglé au back-office', async () => {
    const setup = testSetup();
    const reorder = await put(setup, 'gerant@bella.test', [
      { kind: 'category', itemId: 'cat-desserts', hidden: false, position: 0 },
      { kind: 'category', itemId: 'cat-pizzas', hidden: false, position: 1 },
      { kind: 'category', itemId: 'cat-menus', hidden: false, position: 2 },
      { kind: 'category', itemId: 'cat-boissons', hidden: false, position: 3 },
      { kind: 'product', itemId: 'p-diavola', hidden: false, position: 0 },
      { kind: 'product', itemId: 'p-margherita', hidden: false, position: 1 },
      { kind: 'product', itemId: 'p-regina', hidden: false, position: 2 },
    ]);
    expect(reorder.status).toBe(204);
    const menu = await publicMenu(setup);
    expect(menu.categories.map((c) => c.id).slice(0, 2)).toEqual(['cat-desserts', 'cat-pizzas']);
    expect(menu.categories[1]?.products.map((p) => p.id)).toEqual([
      'p-diavola',
      'p-margherita',
      'p-regina',
    ]);
    // L'aperçu du back-office montre le même ordre, produits masqués compris.
    await put(setup, 'gerant@bella.test', [
      { kind: 'product', itemId: 'p-margherita', hidden: true },
    ]);
    const admin = adminMenuSchema.parse(
      await (
        await setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}/menu`, {
          headers: await as('gerant@bella.test'),
        })
      ).json(),
    );
    expect(admin.categories[1]?.products.map((p) => p.id)).toEqual([
      'p-diavola',
      'p-margherita',
      'p-regina',
    ]);
  });

  it('masquer un produit garde son rang et sa mise en avant', async () => {
    const setup = testSetup();
    await put(setup, 'gerant@bella.test', [
      { kind: 'product', itemId: 'p-regina', hidden: false, position: 0, featured: true },
      { kind: 'product', itemId: 'p-margherita', hidden: false, position: 1 },
      { kind: 'product', itemId: 'p-diavola', hidden: false, position: 2 },
    ]);
    // Équipier : pause sans rang ni mise en avant (l'écran ne les envoie plus).
    expect(
      (
        await put(setup, 'equipe@bella.test', [
          { kind: 'product', itemId: 'p-regina', hidden: true },
        ])
      ).status,
    ).toBe(204);
    expect(
      (
        await put(setup, 'equipe@bella.test', [
          { kind: 'product', itemId: 'p-regina', hidden: false },
        ])
      ).status,
    ).toBe(204);
    const stored = setup.admin.overrides.find((o) => o.itemId === 'p-regina');
    expect(stored).toMatchObject({ hidden: false, position: 0, featured: true });
    const menu = await publicMenu(setup);
    expect(menu.categories.find((c) => c.id === 'cat-pizzas')?.products[0]?.id).toBe('p-regina');
  });

  it('l’équipier met en pause mais ne change ni l’ordre ni la mise en avant', async () => {
    const setup = testSetup();
    await put(setup, 'gerant@bella.test', [
      { kind: 'product', itemId: 'p-regina', hidden: false, position: 2 },
    ]);
    for (const change of [
      { kind: 'product', itemId: 'p-regina', hidden: false, position: 0 },
      { kind: 'product', itemId: 'p-margherita', hidden: false, featured: true },
      { kind: 'category', itemId: 'cat-desserts', hidden: false, position: 0 },
    ]) {
      expect((await put(setup, 'equipe@bella.test', [change])).status).toBe(403);
    }
    // Ancien écran : renvoie le rang enregistré tel quel, accepté.
    expect(
      (
        await put(setup, 'equipe@bella.test', [
          { kind: 'product', itemId: 'p-regina', hidden: true, position: 2 },
        ])
      ).status,
    ).toBe(204);
    expect(
      (
        await put(setup, 'equipe@bella.test', [
          { kind: 'product', itemId: 'p-tiramisu', hidden: true, position: null, featured: false },
        ])
      ).status,
    ).toBe(204);
  });
});
