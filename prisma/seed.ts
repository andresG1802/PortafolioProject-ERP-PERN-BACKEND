import 'dotenv/config';
import { hashSync } from 'bcryptjs';
import { createPrismaClient } from '../src/infrastructure/database/prisma.client';

// ---------------------------------------------------------------------------
// Datos de demo del ERP. Sigue las mismas reglas que la app:
//   - stock = SUM(StockMovement.quantity); las salidas (OUT/TRANSFER_OUT) son negativas.
//   - PurchaseOrder RECEIVED  -> movimientos IN  con reference `PO-<id>`.
//   - SalesOrder CONFIRMED/DELIVERED -> movimientos OUT con reference `SO-<id>`.
// Idempotente: si ya hay productos, no inserta nada de negocio.
// Pseudo-aleatorio con semilla fija: siempre genera los mismos datos.
// ---------------------------------------------------------------------------

const prisma = createPrismaClient();
const PASSWORD = 'Demo123456';

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const daysAgo = (n: number, hour = 10) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(hour, 0, 0, 0);
    return d;
};

const CATEGORIES = [
    { name: 'Tornilleria', description: 'Tornillos, clavos, taquetes y fijaciones' },
    { name: 'Electrico', description: 'Cable, contactos, apagadores e iluminacion' },
    { name: 'Plomeria', description: 'Tuberia, conexiones y llaves' },
    { name: 'Herramientas', description: 'Herramienta manual y electrica' },
    { name: 'Pinturas', description: 'Pinturas, selladores y accesorios' },
];

const SUPPLIERS = [
    { name: 'Fijaciones del Norte SA de CV', email: 'ventas@fijanorte.mx', phone: '81 8340 1100', address: 'Monterrey, NL' },
    { name: 'Electro Mayoreo GDL', email: 'pedidos@electromayoreo.mx', phone: '33 3617 2200', address: 'Guadalajara, Jal' },
    { name: 'Hidraulica Central', email: 'contacto@hidrocentral.mx', phone: '55 5590 3300', address: 'CDMX' },
    { name: 'Herramientas Pro Industrial', email: 'ventas@herrapro.mx', phone: '442 210 4400', address: 'Queretaro, Qro' },
];

const WAREHOUSES = [
    { name: 'Almacen Central', location: 'Monterrey, NL' },
    { name: 'Sucursal Guadalajara', location: 'Guadalajara, Jal' },
];

const CUSTOMERS = [
    { name: 'Constructora Alfa', email: 'compras@alfa.mx', phone: '81 1111 2222', address: 'San Pedro, NL' },
    { name: 'Ferreteria La Esquina', email: 'laesquina@gmail.com', phone: '81 3333 4444', address: 'Guadalupe, NL' },
    { name: 'Instalaciones Electricas Ruiz', email: 'ruiz.ie@outlook.com', phone: '33 5555 6666', address: 'Zapopan, Jal' },
    { name: 'Remodelaciones Garcia', email: 'rgarcia@remodela.mx', phone: '81 7777 8888', address: 'Apodaca, NL' },
    { name: 'Mantenimiento Industrial MX', email: 'mtto@mimx.com', phone: '33 9999 0000', address: 'Tlaquepaque, Jal' },
];

// [nombre, descripcion, precio venta, costo, categoria, proveedor, stock inicial central, ventas/dia aprox]
type P = [string, string, number, number, number, number, number, number];
const PRODUCTS: P[] = [
    ['Tornillo hexagonal 1/2 x 2"', 'Acero galvanizado, caja con 50 pzas', 145, 90, 0, 0, 400, 6],
    ['Clavo estandar 2" (kg)', 'Clavo de acero con cabeza', 48, 30, 0, 0, 300, 5],
    ['Taquete plastico 1/4 (100 pzas)', 'Taquete de expansion para concreto', 65, 38, 0, 0, 120, 4.5], // bajo
    ['Cable THW calibre 12 (100 m)', 'Cobre, aislamiento 600V, color negro', 1450, 1050, 1, 1, 60, 1.2],
    ['Contacto duplex polarizado', 'Color blanco, 15A 127V', 42, 24, 1, 1, 250, 4],
    ['Foco LED 9W luz blanca', 'Base E27, 800 lumenes', 35, 19, 1, 1, 90, 5], // bajo
    ['Apagador sencillo', 'Color blanco, 15A', 38, 21, 1, 1, 200, 2],
    ['Tubo PVC hidraulico 1/2" (6 m)', 'Cedula 40', 89, 55, 2, 2, 150, 2.5],
    ['Codo PVC 90 grados 1/2"', 'Conexion cementar', 9, 4, 2, 2, 600, 8],
    ['Llave de paso 1/2"', 'Laton, roscada', 165, 105, 2, 2, 25, 1.4], // bajo
    ['Taladro percutor 1/2" 650W', 'Incluye maletin y 5 brocas', 1290, 880, 3, 3, 30, 0.5],
    ['Juego de desarmadores 6 pzas', 'Punta plana y phillips, mango ergonomico', 189, 110, 3, 3, 70, 1],
    ['Flexometro 5 m', 'Cinta de acero con freno', 99, 55, 3, 3, 110, 1.5],
    ['Pintura vinilica blanca 19 L', 'Interior/exterior, acabado mate', 1150, 780, 4, 3, 40, 0.8],
    ['Rodillo 9" con charola', 'Felpa para superficie lisa', 120, 68, 4, 3, 60, 0.6],
];

async function main() {
    const password = hashSync(PASSWORD, 10);
    for (const u of [
        { name: 'Administrador', email: 'admin@erp.com', role: 'ADMIN' as const },
        { name: 'Pedro Almacen', email: 'almacen@erp.com', role: 'USER' as const },
    ]) {
        await prisma.user.upsert({ where: { email: u.email }, update: {}, create: { ...u, password } });
    }

    if ((await prisma.product.count()) > 0) {
        console.log('Ya hay productos; no se insertan datos de demo otra vez.');
        return;
    }

    const categories = await Promise.all(CATEGORIES.map((data) => prisma.category.create({ data })));
    const suppliers = await Promise.all(SUPPLIERS.map((data) => prisma.supplier.create({ data })));
    const [central, gdl] = await Promise.all(WAREHOUSES.map((data) => prisma.warehouse.create({ data })));
    const customers = await Promise.all(CUSTOMERS.map((data) => prisma.customer.create({ data })));

    const products: { id: string }[] = [];
    for (const [name, description, price, , cat, sup] of PRODUCTS) {
        products.push(
            await prisma.product.create({
                data: { name, description, price, categoryId: categories[cat].id, supplierId: suppliers[sup].id },
            }),
        );
    }
    const stock = new Map<string, number>(); // `${productId}:${warehouseId}` -> cantidad
    const key = (p: string, w: string) => `${p}:${w}`;
    const move = async (
        type: 'IN' | 'OUT' | 'ADJUSTMENT' | 'TRANSFER_IN' | 'TRANSFER_OUT',
        productId: string,
        warehouseId: string,
        quantity: number,
        createdAt: Date,
        extra: { reason?: string; reference?: string } = {},
    ) => {
        await prisma.stockMovement.create({ data: { type, productId, warehouseId, quantity, createdAt, ...extra } });
        stock.set(key(productId, warehouseId), (stock.get(key(productId, warehouseId)) ?? 0) + quantity);
    };

    // 1) Compras iniciales RECIBIDAS hace 40 dias (una por proveedor) -> carga el inventario.
    let pos = 0;
    for (const [s, supplier] of suppliers.entries()) {
        const lines = PRODUCTS.map((p, i) => ({ p, i })).filter(({ p }) => p[5] === s);
        const po = await prisma.purchaseOrder.create({
            data: {
                status: 'RECEIVED',
                notes: 'Compra inicial de inventario',
                supplierId: supplier.id,
                warehouseId: central.id,
                createdAt: daysAgo(40),
                items: {
                    create: lines.map(({ p, i }) => ({ productId: products[i].id, quantity: p[6], unitCost: p[3] })),
                },
            },
        });
        pos++;
        for (const { p, i } of lines) {
            await move('IN', products[i].id, central.id, p[6], daysAgo(40), { reference: `PO-${po.id}` });
        }
    }

    // 2) Transferencia a Guadalajara (hace 35 dias) de algunos productos.
    for (const i of [0, 4, 8, 12]) {
        const qty = Math.floor(PRODUCTS[i][6] * 0.2);
        await move('TRANSFER_OUT', products[i].id, central.id, -qty, daysAgo(35), { reason: 'Abasto sucursal GDL' });
        await move('TRANSFER_IN', products[i].id, gdl.id, qty, daysAgo(35), { reason: 'Abasto sucursal GDL' });
    }

    // 3) Ventas de los ultimos 30 dias, segun el ritmo diario de cada producto.
    let sos = 0;
    for (let d = 30; d >= 1; d--) {
        const items: { productId: string; quantity: number; unitPrice: number }[] = [];
        PRODUCTS.forEach((p, i) => {
            const qty = Math.round(p[7] * (0.5 + rand()));
            const available = stock.get(key(products[i].id, central.id)) ?? 0;
            if (qty > 0 && qty <= available && rand() < 0.85) {
                items.push({ productId: products[i].id, quantity: qty, unitPrice: p[2] });
            }
        });
        if (!items.length) continue;
        const so = await prisma.salesOrder.create({
            data: {
                status: d > 3 ? 'DELIVERED' : 'CONFIRMED',
                customerId: customers[Math.floor(rand() * customers.length)].id,
                warehouseId: central.id,
                createdAt: daysAgo(d, 12),
                items: { create: items },
            },
        });
        sos++;
        for (const it of items) {
            await move('OUT', it.productId, central.id, -it.quantity, daysAgo(d, 12), { reference: `SO-${so.id}` });
        }
    }

    // 4) Ajuste por merma.
    await move('ADJUSTMENT', products[13].id, central.id, -2, daysAgo(12), { reason: 'Cubetas danadas en almacen' });

    // 5) Ordenes pendientes (sin movimientos todavia).
    await prisma.purchaseOrder.create({
        data: {
            status: 'CONFIRMED',
            notes: 'Reabasto de focos LED, entrega estimada en 5 dias',
            supplierId: suppliers[1].id,
            warehouseId: central.id,
            items: { create: [{ productId: products[5].id, quantity: 200, unitCost: 19 }] },
        },
    });
    await prisma.purchaseOrder.create({
        data: {
            status: 'DRAFT',
            notes: 'Pendiente de cotizar precio de llaves de paso',
            supplierId: suppliers[2].id,
            warehouseId: central.id,
            items: { create: [{ productId: products[9].id, quantity: 50, unitCost: 105 }] },
        },
    });
    await prisma.purchaseOrder.create({
        data: {
            status: 'CANCELLED',
            notes: 'Proveedor sin existencias',
            supplierId: suppliers[3].id,
            warehouseId: gdl.id,
            items: { create: [{ productId: products[10].id, quantity: 10, unitCost: 880 }] },
        },
    });
    pos += 3;
    await prisma.salesOrder.create({
        data: {
            status: 'DRAFT',
            notes: 'Cotizacion para obra en San Pedro',
            customerId: customers[0].id,
            warehouseId: central.id,
            items: {
                create: [
                    { productId: products[3].id, quantity: 5, unitPrice: 1450 },
                    { productId: products[4].id, quantity: 40, unitPrice: 42 },
                ],
            },
        },
    });
    await prisma.salesOrder.create({
        data: {
            status: 'CANCELLED',
            notes: 'Cliente cancelo el pedido',
            customerId: customers[3].id,
            warehouseId: gdl.id,
            items: { create: [{ productId: products[0].id, quantity: 10, unitPrice: 145 }] },
        },
    });
    sos += 2;

    const low = PRODUCTS.map((p, i) => ({ name: p[0], qty: stock.get(key(products[i].id, central.id)) ?? 0 }))
        .filter((x) => x.qty < 40)
        .map((x) => `${x.name} (${x.qty})`);
    console.log(
        `Demo creada (password ${PASSWORD}): ${products.length} productos, ${customers.length} clientes, ` +
            `${suppliers.length} proveedores, ${pos} compras, ${sos} ventas, ${stock.size} saldos de stock.`,
    );
    console.log(`Stock bajo en Almacen Central: ${low.join(', ')}`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
