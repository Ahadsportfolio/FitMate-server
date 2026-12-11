import 'dotenv/config';
import { MongoClient } from 'mongodb';
import {
  SERVICE_CATEGORIES,
  SERVICE_MODES,
} from '../src/utils/constants.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const ALLOWED_DATABASES = /^fixmate[-_](local|test|demo)$/i;
const MAX_PASSWORD_LENGTH = 256;
const IMAGE_URLS = [
  'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1581092918056-0c4c3acd3789?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80',
];

const APPROVED_SERVICES = [
  {
    key: 'ac-cleaning',
    title: 'AC Cleaning and Performance Check',
    category: 'AC',
    description:
      'Detailed air conditioner cleaning, filter care, and performance inspection for a cooler, healthier home.',
    basePrice: 25,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'GEC Circle, Chattogram',
  },
  {
    key: 'smartphone-screen',
    title: 'Smartphone Screen Diagnostics',
    category: 'Smartphone',
    description:
      'Careful screen, touch response, and display diagnostics with a clear repair estimate before work begins.',
    basePrice: 35,
    estimatedDuration: '1 hour',
    serviceMode: 'Shop Drop-off',
    serviceArea: 'Dhanmondi, Dhaka',
  },
  {
    key: 'laptop-diagnostics',
    title: 'Laptop Tune-up and Diagnostics',
    category: 'Laptop & PC',
    description:
      'Hardware checks, fan cleaning, and startup troubleshooting for home and office laptops.',
    basePrice: 30,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Panchlaish, Chattogram',
  },
  {
    key: 'refrigerator-cooling',
    title: 'Refrigerator Cooling Repair',
    category: 'Refrigerator',
    description:
      'Troubleshoot cooling issues, inspect seals and controls, and identify common refrigerator faults.',
    basePrice: 45,
    estimatedDuration: '2-3 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Uttara, Dhaka',
  },
  {
    key: 'tv-picture',
    title: 'TV Picture and Setup Service',
    category: 'TV',
    description:
      'Resolve common picture and connection issues, with careful TV setup and device pairing assistance.',
    basePrice: 28,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Agrabad, Chattogram',
  },
  {
    key: 'washer-maintenance',
    title: 'Washing Machine Maintenance',
    category: 'Washing Machine',
    description:
      'Inspect drainage, vibration, and wash-cycle problems and perform routine washing machine maintenance.',
    basePrice: 32,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Mirpur, Dhaka',
  },
  {
    key: 'electrical-safety',
    title: 'Home Electrical Safety Check',
    category: 'Electrical',
    description:
      'Inspect switches, outlets, and common wiring concerns and explain any recommended next steps.',
    basePrice: 22,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Nasirabad, Chattogram',
  },
  {
    key: 'ac-gas-check',
    title: 'AC Cooling and Gas Inspection',
    category: 'AC',
    description:
      'Check airflow, cooling performance, and refrigerant symptoms before recommending any repair.',
    basePrice: 40,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Banani, Dhaka',
  },
  {
    key: 'phone-charging',
    title: 'Phone Charging Port Repair',
    category: 'Smartphone',
    description:
      'Inspect charging and connection issues and provide a careful repair assessment for your phone.',
    basePrice: 20,
    estimatedDuration: '1 hour',
    serviceMode: 'Shop Drop-off',
    serviceArea: 'GEC Circle, Chattogram',
  },
  {
    key: 'laptop-battery',
    title: 'Laptop Battery and Power Check',
    category: 'Laptop & PC',
    description:
      'Diagnose battery health, charging behavior, and power faults for laptops that need dependable service.',
    basePrice: 38,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Shop Drop-off',
    serviceArea: 'Dhanmondi, Dhaka',
  },
  {
    key: 'fridge-door-seal',
    title: 'Refrigerator Door Seal Service',
    category: 'Refrigerator',
    description:
      'Inspect door alignment and sealing problems that can lead to temperature loss and excess energy use.',
    basePrice: 34,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Khulshi, Chattogram',
  },
  {
    key: 'washer-drainage',
    title: 'Washer Drainage Troubleshooting',
    category: 'Washing Machine',
    description:
      'Find common drainage and cycle issues and recommend practical repair options for your washing machine.',
    basePrice: 29,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Uttara, Dhaka',
  },
];

const EXTRA_SERVICES = [
  {
    key: 'pending-home-electrical',
    title: 'Lighting and Switch Installation',
    category: 'Electrical',
    description:
      'Install or replace household lighting and switches with careful safety checks.',
    basePrice: 24,
    estimatedDuration: '1-2 hours',
    serviceMode: 'Home Visit',
    serviceArea: 'Panchlaish, Chattogram',
    approvalStatus: 'pending',
    isAvailable: true,
  },
  {
    key: 'rejected-tv-repair',
    title: 'Television Repair Consultation',
    category: 'TV',
    description:
      'A sample listing retained for demonstrating rejected-service moderation.',
    basePrice: 26,
    estimatedDuration: '1 hour',
    serviceMode: 'Shop Drop-off',
    serviceArea: 'Mirpur, Dhaka',
    approvalStatus: 'rejected',
    isAvailable: false,
  },
];

const BOOKING_SCENARIOS = [
  {
    key: 'requested',
    serviceKey: 'ac-cleaning',
    status: 'requested',
    history: ['requested'],
    ageDays: 1,
  },
  {
    key: 'accepted',
    serviceKey: 'smartphone-screen',
    status: 'accepted',
    history: ['requested', 'accepted'],
    ageDays: 3,
  },
  {
    key: 'in-progress',
    serviceKey: 'laptop-diagnostics',
    status: 'in-progress',
    history: ['requested', 'accepted', 'in-progress'],
    ageDays: 6,
  },
  {
    key: 'completed-unpaid',
    serviceKey: 'refrigerator-cooling',
    status: 'completed',
    history: ['requested', 'accepted', 'in-progress', 'completed'],
    ageDays: 24,
    paymentStatus: 'unpaid',
  },
  {
    key: 'completed-paid',
    serviceKey: 'tv-picture',
    status: 'completed',
    history: ['requested', 'accepted', 'in-progress', 'completed'],
    ageDays: 58,
    paymentStatus: 'paid',
  },
  {
    key: 'rejected',
    serviceKey: 'washer-maintenance',
    status: 'rejected',
    history: ['requested', 'rejected'],
    ageDays: 90,
  },
  {
    key: 'cancelled',
    serviceKey: 'electrical-safety',
    status: 'cancelled',
    history: ['requested', 'cancelled'],
    ageDays: 120,
  },
];

class SeedError extends Error {}

function assertSafeTarget() {
  if (process.env.NODE_ENV === 'production') {
    throw new SeedError('Refusing to seed while NODE_ENV is production.');
  }
  if (process.env.SEED_DEMO_DATA !== 'true') {
    throw new SeedError(
      'Seeding is disabled. Set SEED_DEMO_DATA=true only for a local/test database.'
    );
  }

  const uri = process.env.MONGODB_URI?.trim();
  const databaseName = process.env.DB_NAME?.trim();
  if (!uri || !databaseName) {
    throw new SeedError('MONGODB_URI and DB_NAME must be configured.');
  }
  if (!ALLOWED_DATABASES.test(databaseName)) {
    throw new SeedError(
      'Use a database named fixmate_demo, fixmate_local, or fixmate_test.'
    );
  }

  let mongoUrl;
  try {
    mongoUrl = new URL(uri);
  } catch {
    throw new SeedError('MONGODB_URI must be a valid local MongoDB URL.');
  }
  const mongoHost = mongoUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !['mongodb:', 'mongodb+srv:'].includes(mongoUrl.protocol) ||
    !LOCAL_HOSTS.has(mongoHost) ||
    mongoUrl.host.includes(',')
  ) {
    throw new SeedError(
      'Refusing to seed a remote database. Use a MongoDB instance bound to localhost.'
    );
  }

  const appAddress = process.env.DEMO_APP_URL?.trim() || 'http://localhost:3000';
  let appUrl;
  try {
    appUrl = new URL(appAddress);
  } catch {
    throw new SeedError('DEMO_APP_URL must point to a local FixMate client.');
  }
  const appHost = appUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    appUrl.protocol !== 'http:' ||
    !LOCAL_HOSTS.has(appHost) ||
    appUrl.username ||
    appUrl.password
  ) {
    throw new SeedError(
      'Refusing to send demo credentials to a remote app. Use http://localhost.'
    );
  }

  return { uri, databaseName, appUrl };
}

function readAccount(prefix, name, role, area, bio, required = true) {
  const email = process.env[`${prefix}_EMAIL`]?.trim().toLowerCase() || '';
  const password = process.env[`${prefix}_PASSWORD`] || '';
  if (!email && !password && !required) return null;
  if (!email || !password) {
    throw new SeedError(`${prefix}_EMAIL and ${prefix}_PASSWORD are required.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new SeedError(`${prefix}_EMAIL must be a valid email address.`);
  }
  if (
    password.length < 6 ||
    password.length > MAX_PASSWORD_LENGTH ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password)
  ) {
    throw new SeedError(
      `${prefix}_PASSWORD must be 6-256 characters and include upper- and lowercase letters.`
    );
  }

  return { name, email, password, role, area, bio };
}

function getAccounts() {
  const admin = readAccount(
    'DEMO_ADMIN',
    'FixMate Demo Admin',
    'admin',
    'Dhaka',
    'Demo administrator account.'
  );
  const technician = readAccount(
    'DEMO_TECHNICIAN',
    'Rahim Ahmed',
    'technician',
    'Chattogram',
    'Verified repair technician for demo bookings.'
  );
  const customer = readAccount(
    'DEMO_CUSTOMER',
    'FixMate Demo Customer',
    'customer',
    'Dhaka',
    'Customer account for demo repair requests.'
  );
  const secondTechnician = readAccount(
    'DEMO_TECHNICIAN_2',
    'Sumaiya Akter',
    'technician',
    'Dhaka',
    'Additional technician account for demo services.',
    false
  );
  const secondCustomer = readAccount(
    'DEMO_CUSTOMER_2',
    'Nadia Ahmed',
    'customer',
    'Chattogram',
    'Additional customer account for demo requests.',
    false
  );

  return {
    admin,
    technicians: [technician, secondTechnician].filter(Boolean),
    customers: [customer, secondCustomer].filter(Boolean),
  };
}

async function authRequest(appUrl, endpoint, body) {
  let response;
  try {
    response = await fetch(new URL(`/api/auth/${endpoint}`, appUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: appUrl.origin,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new SeedError(
      'Could not reach the local FixMate client. Start it before running the seed.'
    );
  }
  return response;
}

async function ensureAccount(users, appUrl, account) {
  const existingUser = await users.findOne(
    { email: account.email },
    { projection: { _id: 1 } }
  );

  if (!existingUser) {
    const signupRole = account.role === 'admin' ? 'customer' : account.role;
    const signupResponse = await authRequest(appUrl, 'sign-up/email', {
      name: account.name,
      email: account.email,
      password: account.password,
      role: signupRole,
      phone: '+8801700000000',
      area: account.area,
      bio: account.bio,
    });
    if (!signupResponse.ok) {
      throw new SeedError(
        `Could not create the ${account.role} demo account (HTTP ${signupResponse.status}).`
      );
    }
  }

  const loginResponse = await authRequest(appUrl, 'sign-in/email', {
    email: account.email,
    password: account.password,
  });
  if (!loginResponse.ok) {
    throw new SeedError(
      `Could not verify the ${account.role} demo account credentials (HTTP ${loginResponse.status}). Existing passwords are not changed.`
    );
  }

  const user = await users.findOne({ email: account.email });
  if (!user) {
    throw new SeedError(
      `The ${account.role} account was not created in the configured database.`
    );
  }

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        name: account.name,
        role: account.role,
        phone: '+8801700000000',
        area: account.area,
        bio: account.bio,
        updatedAt: new Date(),
      },
    }
  );
  return { name: account.name, email: account.email };
}

function validateServiceDefinition(service) {
  if (!SERVICE_CATEGORIES.includes(service.category)) {
    throw new SeedError(`Invalid seeded service category: ${service.category}`);
  }
  if (!SERVICE_MODES.includes(service.serviceMode)) {
    throw new SeedError(`Invalid seeded service mode: ${service.serviceMode}`);
  }
}

async function upsertService(services, definition, technician, index, now) {
  validateServiceDefinition(definition);
  const existing = await services.findOne(
    { demoKey: definition.key },
    { projection: { createdAt: 1 } }
  );
  const document = {
    demoKey: definition.key,
    title: definition.title,
    category: definition.category,
    description: definition.description,
    image: IMAGE_URLS[index % IMAGE_URLS.length],
    basePrice: definition.basePrice,
    estimatedDuration: definition.estimatedDuration,
    serviceMode: definition.serviceMode,
    serviceArea: definition.serviceArea,
    technicianName: technician.name,
    technicianEmail: technician.email,
    approvalStatus: definition.approvalStatus || 'approved',
    isAvailable: definition.isAvailable !== false,
    createdAt: existing?.createdAt || new Date(now.getTime() - index * 3600000),
    updatedAt: now,
  };

  await services.updateOne(
    { demoKey: definition.key },
    { $set: document },
    { upsert: true }
  );
  return services.findOne({ demoKey: definition.key });
}

async function seedServices(db, technicians, now) {
  const services = db.collection('services');
  const serviceByKey = new Map();
  const definitions = [
    ...APPROVED_SERVICES.map((service) => ({
      ...service,
      approvalStatus: 'approved',
      isAvailable: true,
    })),
    ...EXTRA_SERVICES,
  ];

  for (const [index, definition] of definitions.entries()) {
    const technician = technicians[index % technicians.length];
    const service = await upsertService(
      services,
      definition,
      technician,
      index,
      now
    );
    if (!service) {
      throw new SeedError(`Could not save demo service "${definition.key}".`);
    }
    serviceByKey.set(definition.key, service);
  }
  return serviceByKey;
}

function getHistory(statuses, createdAt) {
  return statuses.map((status, index) => ({
    status,
    changedAt: new Date(createdAt.getTime() + index * 3600000),
  }));
}

async function seedBookings(db, serviceByKey, customers, now) {
  const bookings = db.collection('bookings');
  const payments = db.collection('payments');
  const seededBookings = [];

  for (const [index, scenario] of BOOKING_SCENARIOS.entries()) {
    const service = serviceByKey.get(scenario.serviceKey);
    if (!service) {
      throw new SeedError(`Missing service for demo booking "${scenario.key}".`);
    }

    const customer = customers[index % customers.length];
    const createdAt = new Date(now.getTime() - scenario.ageDays * 86400000);
    const isPaid = scenario.paymentStatus === 'paid';
    const isCompleted = scenario.status === 'completed';
    const finalAmount = isCompleted
      ? Number((service.basePrice * (isPaid ? 1.2 : 1.1)).toFixed(2))
      : service.basePrice;
    const booking = {
      demoKey: scenario.key,
      serviceId: String(service._id),
      serviceTitle: service.title,
      serviceImage: service.image,
      category: service.category,
      basePrice: service.basePrice,
      technicianName: service.technicianName,
      technicianEmail: service.technicianEmail,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: '+8801700000000',
      address: customer.area === 'Dhaka'
        ? 'House 17, Road 4, Dhanmondi, Dhaka'
        : 'House 24, Road 11, Khulshi, Chattogram',
      preferredDate: isCompleted || scenario.status === 'rejected' || scenario.status === 'cancelled'
        ? new Date(createdAt.getTime() + 86400000)
        : new Date(now.getTime() + 3 * 86400000),
      problemDescription:
        'The device needs a careful inspection and repair estimate.',
      status: scenario.status,
      finalAmount,
      paymentStatus: scenario.paymentStatus || 'unpaid',
      statusHistory: getHistory(scenario.history, createdAt),
      createdAt,
      updatedAt: now,
    };

    await bookings.updateOne(
      { demoKey: scenario.key },
      { $set: booking },
      { upsert: true }
    );
    const savedBooking = await bookings.findOne({ demoKey: scenario.key });
    if (!savedBooking) {
      throw new SeedError(`Could not save demo booking "${scenario.key}".`);
    }
    seededBookings.push(savedBooking);

    if (isPaid) {
      const bookingId = String(savedBooking._id);
      const payment = {
        bookingId,
        serviceTitle: booking.serviceTitle,
        customerName: booking.customerName,
        customerEmail: booking.customerEmail,
        technicianName: booking.technicianName,
        technicianEmail: booking.technicianEmail,
        amount: booking.finalAmount,
        currency: 'usd',
        transactionId: `pi_seed_${scenario.key}`,
        stripeSessionId: `cs_test_seed_${scenario.key}`,
        paymentStatus: 'paid',
        paidAt: new Date(createdAt.getTime() + scenario.history.length * 3600000),
      };
      await payments.updateOne(
        { bookingId },
        { $set: payment },
        { upsert: true }
      );
    }
  }

  return seededBookings.length;
}

async function seedDemoData() {
  if (process.argv.includes('--help')) {
    console.log(
      'Run `npm run seed:demo` only with SEED_DEMO_DATA=true, a local MongoDB database named fixmate_demo/fixmate_local/fixmate_test, and a local FixMate client.'
    );
    return;
  }

  const { uri, databaseName, appUrl } = assertSafeTarget();
  const accounts = getAccounts();
  const client = new MongoClient(uri, { maxPoolSize: 3 });

  try {
    await client.connect();
    const db = client.db(databaseName);
    const users = db.collection('user');

    await ensureAccount(users, appUrl, accounts.admin);
    const technicians = [];
    for (const account of accounts.technicians) {
      technicians.push(await ensureAccount(users, appUrl, account));
    }
    const customers = [];
    for (const account of accounts.customers) {
      customers.push(await ensureAccount(users, appUrl, account));
    }

    const now = new Date();
    const serviceByKey = await seedServices(db, technicians, now);
    const bookingCount = await seedBookings(db, serviceByKey, customers, now);

    console.log(
      `Seeded demo accounts, ${serviceByKey.size} services, ${bookingCount} bookings, and matching demo payment records in ${databaseName}.`
    );
    console.log(
      'Account emails and passwords were not printed. Review your ignored local .env file for the configured demo credentials.'
    );
    console.log('The configured local account received the admin role.');
  } finally {
    await client.close();
  }
}

function formatSeedError(error) {
  if (error instanceof SeedError) {
    return `Demo seed refused: ${error.message}`;
  }

  const name = error instanceof Error ? error.name : 'UnknownError';
  let message = error instanceof Error ? error.message : String(error);
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) {
    message = message.split(uri).join('[configured MongoDB URI]');
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (
      key.startsWith('DEMO_') &&
      /_(EMAIL|PASSWORD)$/.test(key) &&
      value
    ) {
      message = message.split(value).join('[configured demo credential]');
    }
  }
  message = message.replace(
    /mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi,
    '[MongoDB URI]'
  );
  return `Demo seed failed (${name}): ${message}`;
}

seedDemoData().catch((error) => {
  console.error(formatSeedError(error));
  process.exitCode = 1;
});