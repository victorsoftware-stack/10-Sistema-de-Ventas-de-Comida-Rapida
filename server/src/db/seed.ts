import type { Db } from './connection.js';
import { hashPassword } from '../security/crypto.js';

export const DEMO_USERS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    username: 'admin',
    name: 'Carlos Administrador',
    role: 'ADMIN' as const,
    password: 'BarrioAdmin2026!',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    username: 'cajero',
    name: 'Camila Cajera',
    role: 'CASHIER' as const,
    password: 'BarrioCaja2026!',
  },
];

export const SEED_CATEGORIES = [
  { id: 'cat-burgers', slug: 'burgers', name_es: 'Hamburguesas', name_en: 'Burgers', icon: 'flame', sort_order: 1 },
  { id: 'cat-hotdogs', slug: 'hotdogs', name_es: 'Perros Calientes', name_en: 'Hot Dogs', icon: 'utensils', sort_order: 2 },
  { id: 'cat-salchipapas', slug: 'salchipapas', name_es: 'Salchipapas y Papas', name_en: 'Loaded Fries & Wings', icon: 'sparkles', sort_order: 3 },
  { id: 'cat-combos', slug: 'combos', name_es: 'Combos del Barrio', name_en: 'Barrio Combos', icon: 'shopping-bag', sort_order: 4 },
  { id: 'cat-drinks', slug: 'drinks', name_es: 'Bebidas y Malteadas', name_en: 'Drinks & Shakes', icon: 'cup-soda', sort_order: 5 },
  { id: 'cat-desserts', slug: 'desserts', name_es: 'Postres y Antojos', name_en: 'Desserts & Treats', icon: 'ice-cream', sort_order: 6 },
];

export const SEED_PRODUCTS = [
  // Hamburguesas / Burgers
  {
    id: 'prod-burger-clasica',
    category_id: 'cat-burgers',
    name_es: 'Clásica de Barrio',
    name_en: 'Classic Barrio Burger',
    description_es: '150g de carne a la parrilla, queso cheddar derretido, lechuga fresca, tomate y salsa rosada de la casa.',
    description_en: '150g flame-grilled beef patty, melted cheddar, crisp lettuce, tomato, and signature house pink sauce.',
    price_cop: 16500,
    image_path: '/images/burger.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-burger-doble-smash',
    category_id: 'cat-burgers',
    name_es: 'Doble Smash Cheddar',
    name_en: 'Double Smash Cheddar',
    description_es: 'Doble carne smash crocante, doble cheddar fundido, tocineta ahumada y cebolla caramelizada en pan brioche.',
    description_en: 'Double crispy smash patties, double melted cheddar, smoky bacon, and caramelized onions on brioche.',
    price_cop: 23500,
    image_path: '/images/burger.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-burger-pollo-crispy',
    category_id: 'cat-burgers',
    name_es: 'Pollo Crispy BBQ',
    name_en: 'Crispy BBQ Chicken',
    description_es: 'Pechuga apanada extra crocante, ensalada coleslaw morada, pepinillos y baño de salsa BBQ ahumada.',
    description_en: 'Extra-crispy fried chicken breast, crunchy purple coleslaw, pickles, and smoky BBQ glaze.',
    price_cop: 19500,
    image_path: '/images/chicken-burger.jpg',
    badge: 'new',
  },
  {
    id: 'prod-burger-callejera',
    category_id: 'cat-burgers',
    name_es: 'La Callejera Picante',
    name_en: 'Spicy Street Burger',
    description_es: 'Carne a la brasa, jalapeños, tocineta crocante, papitas ripio, queso doble crema y salsa brava.',
    description_en: 'Grilled beef, fiery jalapenos, crispy bacon, crunchy potato sticks, melted cheese, and spicy sauce.',
    price_cop: 21500,
    image_path: '/images/burger.jpg',
    badge: 'spicy',
  },

  // Perros Calientes / Hot Dogs
  {
    id: 'prod-hotdog-especial',
    category_id: 'cat-hotdogs',
    name_es: 'Perro Especial del Barrio',
    name_en: 'Barrio Special Hot Dog',
    description_es: 'Salchicha americana a la plancha, montaña de papitas ripio, queso fundido, piña, tártara y salsa rosada.',
    description_en: 'Griddled jumbo sausage piled with crispy potato sticks, melted cheese, pineapple, garlic, and pink sauce.',
    price_cop: 14500,
    image_path: '/images/hotdog.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-hotdog-choriperro',
    category_id: 'cat-hotdogs',
    name_es: 'Choriperro a la Brasa',
    name_en: 'Grilled Chorizo Dog',
    description_es: 'Chorizo santarrosano asado, chimichurri de la casa, queso mozzarella gratinado y cebolla grille.',
    description_en: 'Char-grilled Colombian chorizo, fresh house chimichurri, gratinated mozzarella, and grilled onions.',
    price_cop: 16500,
    image_path: '/images/choriperro.jpg',
    badge: 'spicy',
  },
  {
    id: 'prod-hotdog-suizo',
    category_id: 'cat-hotdogs',
    name_es: 'Perro Suizo Tocineta',
    name_en: 'Swiss Bacon Dog',
    description_es: 'Salchicha suiza premium envuelta en tocineta ahumada, queso cheddar tibio y papitas crocantes.',
    description_en: 'Premium Swiss sausage wrapped in smoky bacon, warm cheddar cheese sauce, and crispy potato sticks.',
    price_cop: 18500,
    image_path: '/images/hotdog.jpg',
    badge: null,
  },
  {
    id: 'prod-hotdog-sencillo',
    category_id: 'cat-hotdogs',
    name_es: 'Perro Clásico Callejero',
    name_en: 'Classic Street Dog',
    description_es: 'Pan suave tostado, salchicha tradicional, papitas ripio y trío de salsas del barrio.',
    description_en: 'Soft toasted bun, classic griddled hot dog, crushed potato sticks, and signature sauce trio.',
    price_cop: 11000,
    image_path: '/images/hotdog.jpg',
    badge: null,
  },

  // Salchipapas, Papas y Alitas / Loaded Fries & Wings
  {
    id: 'prod-salchi-suprema',
    category_id: 'cat-salchipapas',
    name_es: 'Salchipapa Suprema',
    name_en: 'Supreme Salchipapa',
    description_es: 'Papas a la francesa doradas, salchicha ranchera salteada, queso cheddar, tocineta, maíz tierno y salsas.',
    description_en: 'Golden french fries loaded with seared sliced sausages, melted cheddar, bacon bits, sweet corn, and sauces.',
    price_cop: 22000,
    image_path: '/images/salchipapa.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-papas-locas',
    category_id: 'cat-salchipapas',
    name_es: 'Papas Locas Cheddar & Bacon',
    name_en: 'Crazy Cheddar Bacon Fries',
    description_es: 'Porción gigante de papas crocantes bañadas en salsa cheddar caliente, trozos de tocineta y cebollín.',
    description_en: 'Generous basket of crispy fries smothered in hot cheddar sauce, crispy bacon bits, and fresh scallions.',
    price_cop: 16000,
    image_path: '/images/loaded-fries.jpg',
    badge: null,
  },
  {
    id: 'prod-alitas-bbq',
    category_id: 'cat-salchipapas',
    name_es: 'Alitas BBQ Miel x8',
    name_en: 'Honey BBQ Wings (8 pcs)',
    description_es: '8 alitas jugosas glaseadas en BBQ miel con ajonjolí, acompañadas de papas a la francesa y dip ranch.',
    description_en: '8 juicy wings glazed in smoky honey BBQ with sesame seeds, served with golden fries and ranch dip.',
    price_cop: 24500,
    image_path: '/images/wings.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-alitas-picantes',
    category_id: 'cat-salchipapas',
    name_es: 'Alitas Búfalo Picantes x8',
    name_en: 'Spicy Buffalo Wings (8 pcs)',
    description_es: '8 alitas bañadas en salsa búfalo picante artesanal con dip cremoso de ajo y apio fresco.',
    description_en: '8 crispy wings tossed in tangy house buffalo hot sauce with creamy garlic ranch dip.',
    price_cop: 24500,
    image_path: '/images/wings.jpg',
    badge: 'spicy',
  },
  {
    id: 'prod-aros-cebolla',
    category_id: 'cat-salchipapas',
    name_es: 'Aros de Cebolla Crunch x10',
    name_en: 'Crunchy Onion Rings (10 pcs)',
    description_es: '10 aros de cebolla apanados súper dorados servidos con salsa tártara y BBQ.',
    description_en: '10 golden-brown crispy breaded onion rings served with house tartar and BBQ dipping sauces.',
    price_cop: 12000,
    image_path: '/images/wings.jpg',
    badge: null,
  },

  // Combos del Barrio / Value Combos
  {
    id: 'prod-combo-barrio',
    category_id: 'cat-combos',
    name_es: 'Combo Barrio (Burger + Papas + Bebida)',
    name_en: 'Barrio Combo (Burger + Fries + Drink)',
    description_es: 'Hamburguesa Clásica de Barrio + porción de papas francesas doradas + gaseosa fría 400ml.',
    description_en: 'Classic Barrio Burger + golden crispy french fries + ice-cold 400ml soft drink.',
    price_cop: 24900,
    image_path: '/images/combo.jpg',
    badge: 'combo',
  },
  {
    id: 'prod-combo-smash',
    category_id: 'cat-combos',
    name_es: 'Combo Doble Smash + Malteada',
    name_en: 'Double Smash & Shake Combo',
    description_es: 'Hamburguesa Doble Smash Cheddar + papas con cheddar + malteada cremosa de Oreo.',
    description_en: 'Double Smash Cheddar Burger + cheesy fries + creamy Oreo milkshake.',
    price_cop: 36900,
    image_path: '/images/combo.jpg',
    badge: 'combo',
  },
  {
    id: 'prod-combo-pareja',
    category_id: 'cat-combos',
    name_es: 'Combo Pareja Callejera',
    name_en: 'Street Duo Combo (For 2)',
    description_es: '1 Hamburguesa Clásica + 1 Perro Especial + Salchipapa mediana para compartir + 2 bebidas frías.',
    description_en: '1 Classic Burger + 1 Special Hot Dog + shareable Salchipapa + 2 ice-cold drinks.',
    price_cop: 46900,
    image_path: '/images/combo.jpg',
    badge: 'combo',
  },
  {
    id: 'prod-combo-familiar',
    category_id: 'cat-combos',
    name_es: 'Mega Combo Familiar x4',
    name_en: 'Family Feast Combo (For 4)',
    description_es: '2 Hamburguesas Clásicas + 2 Perros Especiales + Alitas BBQ x8 + Papas gigantes + Gaseosa 1.5L.',
    description_en: '2 Classic Burgers + 2 Special Hot Dogs + 8 BBQ Wings + Giant Fries + 1.5L Soda.',
    price_cop: 79900,
    image_path: '/images/combo.jpg',
    badge: 'combo',
  },

  // Bebidas y Malteadas / Drinks & Shakes
  {
    id: 'prod-drink-limonada-coco',
    category_id: 'cat-drinks',
    name_es: 'Limonada de Coco Cremosa',
    name_en: 'Creamy Coconut Lemonade',
    description_es: 'Refrescante granizado artesanal de limón recién exprimido con crema de coco natural.',
    description_en: 'Refreshing blended fresh-squeezed lime with rich tropical coconut cream.',
    price_cop: 9500,
    image_path: '/images/drinks.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-drink-malteada-oreo',
    category_id: 'cat-drinks',
    name_es: 'Malteada de Oreo',
    name_en: 'Oreo Cookies Milkshake',
    description_es: 'Helado de vainilla artesanal licuado con galletas Oreo, crema chantilly y salsa de chocolate.',
    description_en: 'Rich vanilla ice cream blended with Oreo cookies, topped with whipped cream and chocolate drizzle.',
    price_cop: 12500,
    image_path: '/images/drinks.jpg',
    badge: 'new',
  },
  {
    id: 'prod-drink-maracuya',
    category_id: 'cat-drinks',
    name_es: 'Jugo Natural de Maracuyá',
    name_en: 'Fresh Passionfruit Juice',
    description_es: 'Pulpa 100% natural de maracuyá bien frío en agua o leche.',
    description_en: 'Chilled 100% natural Colombian passionfruit juice served over ice.',
    price_cop: 7500,
    image_path: '/images/juice.jpg',
    badge: null,
  },
  {
    id: 'prod-drink-gaseosa',
    category_id: 'cat-drinks',
    name_es: 'Gaseosa Personal 400ml',
    name_en: 'Ice-Cold Soda 400ml',
    description_es: 'Cola, Manzana, Colombiana o Naranja servida bien fría con hielo y limón.',
    description_en: 'Cola, Apple, Colombiana, or Orange served ice-cold with lime.',
    price_cop: 5000,
    image_path: '/images/juice.jpg',
    badge: null,
  },

  // Postres y Antojos / Desserts & Treats
  {
    id: 'prod-dessert-churros',
    category_id: 'cat-desserts',
    name_es: 'Churros con Arequipe x6',
    name_en: 'Cinnamon Churros & Caramel (6 pcs)',
    description_es: '6 churros recién fritos con azúcar y canela acompañados de generoso arequipe colombiano.',
    description_en: '6 warm crispy cinnamon-sugar churros served with rich Colombian dulce de leche dipping cup.',
    price_cop: 10500,
    image_path: '/images/desserts.jpg',
    badge: 'popular',
  },
  {
    id: 'prod-dessert-brownie',
    category_id: 'cat-desserts',
    name_es: 'Brownie Tibio con Helado',
    name_en: 'Warm Brownie & Ice Cream',
    description_es: 'Brownie melcochudo de chocolate semiamargo con bola de helado de vainilla y salsa de arequipe.',
    description_en: 'Warm fudgy dark chocolate brownie topped with a scoop of vanilla ice cream and caramel.',
    price_cop: 12000,
    image_path: '/images/desserts.jpg',
    badge: 'new',
  },
  {
    id: 'prod-dessert-papas-solas',
    category_id: 'cat-desserts',
    name_es: 'Porción Papas a la Francesa',
    name_en: 'Crispy French Fries Side',
    description_es: 'Papas doraditas con sal marina y salsa rosada de la casa.',
    description_en: 'Golden crispy french fries with sea salt and house pink sauce.',
    price_cop: 7000,
    image_path: '/images/loaded-fries.jpg',
    badge: null,
  },
];

export const SEED_INGREDIENTS = [
  { id: 'ing-pan-brioche', name_es: 'Pan Brioche Hamburguesa', name_en: 'Brioche Burger Bun', unit: 'und', stock_qty: 60, min_stock_qty: 12, cost_cop: 1200 },
  { id: 'ing-carne-smash', name_es: 'Carne Smash 150g', name_en: 'Beef Smash Patty 150g', unit: 'und', stock_qty: 70, min_stock_qty: 15, cost_cop: 4500 },
  { id: 'ing-pechuga-crispy', name_es: 'Pechuga Apanada Crispy', name_en: 'Crispy Chicken Breast', unit: 'und', stock_qty: 35, min_stock_qty: 8, cost_cop: 4200 },
  { id: 'ing-pan-perro', name_es: 'Pan Suave Perro Caliente', name_en: 'Hot Dog Bun', unit: 'und', stock_qty: 55, min_stock_qty: 12, cost_cop: 900 },
  { id: 'ing-salchicha', name_es: 'Salchicha Americana / Ranchera', name_en: 'Jumbo Sausage', unit: 'und', stock_qty: 80, min_stock_qty: 15, cost_cop: 2400 },
  { id: 'ing-chorizo', name_es: 'Chorizo Santarrosano', name_en: 'Colombian Chorizo', unit: 'und', stock_qty: 30, min_stock_qty: 8, cost_cop: 3100 },
  { id: 'ing-papas', name_es: 'Porción Papas Francesa (250g)', name_en: 'French Fries Portion (250g)', unit: 'porc', stock_qty: 90, min_stock_qty: 20, cost_cop: 2000 },
  { id: 'ing-queso-cheddar', name_es: 'Queso Cheddar Fundido', name_en: 'Melted Cheddar Cheese', unit: 'porc', stock_qty: 100, min_stock_qty: 20, cost_cop: 1100 },
  { id: 'ing-tocineta', name_es: 'Tocineta Ahumada', name_en: 'Smoked Bacon', unit: 'porc', stock_qty: 50, min_stock_qty: 10, cost_cop: 1800 },
  { id: 'ing-alitas', name_es: 'Alitas de Pollo (x8)', name_en: 'Chicken Wings Pack (8 pcs)', unit: 'pack', stock_qty: 28, min_stock_qty: 6, cost_cop: 7500 },
  { id: 'ing-bebida', name_es: 'Bebida / Base Frutal', name_en: 'Cold Drink / Fruit Base', unit: 'und', stock_qty: 85, min_stock_qty: 15, cost_cop: 1800 },
  { id: 'ing-postre', name_es: 'Base Postre (Churros / Brownie)', name_en: 'Dessert Base (Churros / Brownie)', unit: 'porc', stock_qty: 35, min_stock_qty: 8, cost_cop: 2800 },
];

export const SEED_RECIPES: Array<[string, string, number]> = [
  ['prod-burger-clasica', 'ing-pan-brioche', 1],
  ['prod-burger-clasica', 'ing-carne-smash', 1],
  ['prod-burger-clasica', 'ing-queso-cheddar', 1],
  ['prod-burger-doble-smash', 'ing-pan-brioche', 1],
  ['prod-burger-doble-smash', 'ing-carne-smash', 2],
  ['prod-burger-doble-smash', 'ing-queso-cheddar', 2],
  ['prod-burger-doble-smash', 'ing-tocineta', 1],
  ['prod-burger-pollo-crispy', 'ing-pan-brioche', 1],
  ['prod-burger-pollo-crispy', 'ing-pechuga-crispy', 1],
  ['prod-burger-callejera', 'ing-pan-brioche', 1],
  ['prod-burger-callejera', 'ing-carne-smash', 1],
  ['prod-burger-callejera', 'ing-tocineta', 1],
  ['prod-hotdog-especial', 'ing-pan-perro', 1],
  ['prod-hotdog-especial', 'ing-salchicha', 1],
  ['prod-hotdog-choriperro', 'ing-pan-perro', 1],
  ['prod-hotdog-choriperro', 'ing-chorizo', 1],
  ['prod-hotdog-suizo', 'ing-pan-perro', 1],
  ['prod-hotdog-suizo', 'ing-salchicha', 1],
  ['prod-hotdog-suizo', 'ing-tocineta', 1],
  ['prod-hotdog-sencillo', 'ing-pan-perro', 1],
  ['prod-hotdog-sencillo', 'ing-salchicha', 1],
  ['prod-salchi-suprema', 'ing-papas', 1.5],
  ['prod-salchi-suprema', 'ing-salchicha', 2],
  ['prod-salchi-suprema', 'ing-queso-cheddar', 1],
  ['prod-papas-locas', 'ing-papas', 1.5],
  ['prod-papas-locas', 'ing-queso-cheddar', 1],
  ['prod-papas-locas', 'ing-tocineta', 1],
  ['prod-alitas-bbq', 'ing-alitas', 1],
  ['prod-alitas-bbq', 'ing-papas', 1],
  ['prod-alitas-picantes', 'ing-alitas', 1],
  ['prod-aros-cebolla', 'ing-papas', 1],
  ['prod-combo-barrio', 'ing-pan-brioche', 1],
  ['prod-combo-barrio', 'ing-carne-smash', 1],
  ['prod-combo-barrio', 'ing-papas', 1],
  ['prod-combo-barrio', 'ing-bebida', 1],
  ['prod-combo-smash', 'ing-pan-brioche', 1],
  ['prod-combo-smash', 'ing-carne-smash', 2],
  ['prod-combo-smash', 'ing-papas', 1],
  ['prod-combo-smash', 'ing-bebida', 1],
  ['prod-combo-pareja', 'ing-pan-brioche', 1],
  ['prod-combo-pareja', 'ing-pan-perro', 1],
  ['prod-combo-pareja', 'ing-carne-smash', 1],
  ['prod-combo-pareja', 'ing-salchicha', 2],
  ['prod-combo-pareja', 'ing-papas', 1],
  ['prod-combo-pareja', 'ing-bebida', 2],
  ['prod-combo-familiar', 'ing-pan-brioche', 2],
  ['prod-combo-familiar', 'ing-pan-perro', 2],
  ['prod-combo-familiar', 'ing-carne-smash', 2],
  ['prod-combo-familiar', 'ing-salchicha', 2],
  ['prod-combo-familiar', 'ing-alitas', 1],
  ['prod-combo-familiar', 'ing-papas', 2],
  ['prod-combo-familiar', 'ing-bebida', 2],
  ['prod-drink-limonada-coco', 'ing-bebida', 1],
  ['prod-drink-malteada-oreo', 'ing-bebida', 1],
  ['prod-drink-maracuya', 'ing-bebida', 1],
  ['prod-drink-gaseosa', 'ing-bebida', 1],
  ['prod-dessert-churros', 'ing-postre', 1],
  ['prod-dessert-brownie', 'ing-postre', 1],
  ['prod-dessert-papas-solas', 'ing-papas', 1],
];

export const SEED_CUSTOMERS = [
  {
    id: 'aaaaaaaa-1111-4111-8111-111111111111',
    name: 'María Fernanda Vecina',
    phone: '3105551122',
    address: 'Calle 45 #14-22 Apto 301',
    neighborhood: 'La Floresta',
    delivery_fee_cop: 3500,
    notes: 'Timbrar en portería, salsa rosada extra',
  },
  {
    id: 'bbbbbbbb-2222-4222-8222-222222222222',
    name: 'Don Carlos Taller',
    phone: '3155553344',
    address: 'Carrera 12 #44-18 Local 2',
    neighborhood: 'Centro Barrio',
    delivery_fee_cop: 3000,
    notes: 'Paga casi siempre por Nequi',
  },
  {
    id: 'cccccccc-3333-4333-8333-333333333333',
    name: 'Familia Rodríguez',
    phone: '3205556677',
    address: 'Calle 48 #10-05 Casa Blanca',
    neighborhood: 'San Antonio',
    delivery_fee_cop: 5000,
    notes: 'Suelen pedir Mega Combo Familiar los viernes',
  },
  {
    id: 'dddddddd-4444-4444-8444-444444444444',
    name: 'Laura Torres',
    phone: '3015558899',
    address: 'Diagonal 46 #15-40 Torre B',
    neighborhood: 'El Recreo',
    delivery_fee_cop: 4000,
    notes: 'Sin cebolla en hamburguesas',
  },
];

export function seedDatabase(db: Db): void {
  const now = new Date().toISOString();

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, username, name, role, password_hash, active, must_change_password, created_at)
    VALUES (?, ?, ?, ?, ?, 1, 0, ?)
  `);
  for (const user of DEMO_USERS) {
    insertUser.run(user.id, user.username, user.name, user.role, hashPassword(user.password), now);
  }

  const insertCategory = db.prepare(`
    INSERT OR IGNORE INTO categories (id, slug, name_es, name_en, icon, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const cat of SEED_CATEGORIES) {
    insertCategory.run(cat.id, cat.slug, cat.name_es, cat.name_en, cat.icon, cat.sort_order);
  }

  const insertProduct = db.prepare(`
    INSERT OR IGNORE INTO products (
      id, category_id, name_es, name_en, description_es, description_en,
      price_cop, image_path, badge, available, version, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
  `);
  const upgradeSvgToRealPhoto = db.prepare(`
    UPDATE products SET image_path = ?, updated_at = ?
    WHERE id = ? AND image_path LIKE '/images/%.svg'
  `);

  for (const prod of SEED_PRODUCTS) {
    insertProduct.run(
      prod.id,
      prod.category_id,
      prod.name_es,
      prod.name_en,
      prod.description_es,
      prod.description_en,
      prod.price_cop,
      prod.image_path,
      prod.badge,
      now
    );
    // Upgrade legacy seeded SVG paths to our real commercial food photography
    upgradeSvgToRealPhoto.run(prod.image_path, now, prod.id);
  }

  const insertIngredient = db.prepare(`
    INSERT OR IGNORE INTO ingredients (id, name_es, name_en, unit, stock_qty, min_stock_qty, cost_cop, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const ing of SEED_INGREDIENTS) {
    insertIngredient.run(ing.id, ing.name_es, ing.name_en, ing.unit, ing.stock_qty, ing.min_stock_qty, ing.cost_cop, now);
  }

  const insertRecipe = db.prepare(`
    INSERT OR IGNORE INTO product_recipes (product_id, ingredient_id, quantity_needed)
    VALUES (?, ?, ?)
  `);
  for (const [productId, ingredientId, qty] of SEED_RECIPES) {
    insertRecipe.run(productId, ingredientId, qty);
  }

  const insertCustomer = db.prepare(`
    INSERT OR IGNORE INTO customers (id, name, phone, address, neighborhood, delivery_fee_cop, orders_count, total_spent_cop, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
  `);
  for (const cust of SEED_CUSTOMERS) {
    insertCustomer.run(
      cust.id,
      cust.name,
      cust.phone,
      cust.address,
      cust.neighborhood,
      cust.delivery_fee_cop,
      cust.notes,
      now
    );
  }

  db.prepare(`
    INSERT OR IGNORE INTO business_settings (
      id, brand_name_es, brand_name_en, nit, legal_name, address, whatsapp,
      nequi_number, daviplata_number, dian_resolution, dian_prefix, default_delivery_fee_cop, tax_rate_percent
    ) VALUES (
      1, 'Sabor de Barrio', 'Barrio Bites', '901.458.221-7', 'Sabor de Barrio Comidas Rápidas S.A.S.',
      'Calle 45 #12-30 · Todos los días 4:00 PM – 11:30 PM', '+57 310 555 0199',
      '3105550199', '3105550199', 'Res. DIAN No. 18764000123456 · Hab. POS Electrónico', 'SB', 4000, 8
    )
  `).run();
}
