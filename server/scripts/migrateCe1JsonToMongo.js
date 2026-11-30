import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverDirectory = path.resolve(scriptDirectory, '..');
const envFilePath = path.join(serverDirectory, '.env');
const sourceDirectory = 'C:\\Users\\DELL\\Desktop\\beeG19\\beeG19\\server\\data';

const collections = [
  { name: 'users', fileName: 'users.json', Model: User },
  { name: 'products', fileName: 'products.json', Model: Product },
  { name: 'orders', fileName: 'orders.json', Model: Order },
];

class TargetCollectionNotEmptyError extends Error {
  constructor(collectionName) {
    super();
    this.collectionName = collectionName;
  }
}

function loadEnvironment() {
  if (typeof process.loadEnvFile !== 'function') {
    return;
  }

  try {
    process.loadEnvFile(envFilePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
  }
}

function addValidationError(errors, collection, recordIndex, fieldPath, type) {
  errors.push({ collection, recordIndex, fieldPath, type });
}

async function readSourceCollection(collection, errors) {
  let contents;
  try {
    contents = await fs.readFile(path.join(sourceDirectory, collection.fileName), 'utf8');
  } catch {
    addValidationError(errors, collection.name, null, '$file', 'SOURCE_READ');
    return null;
  }

  let records;
  try {
    records = JSON.parse(contents);
  } catch {
    addValidationError(errors, collection.name, null, '$file', 'INVALID_JSON');
    return null;
  }

  if (!Array.isArray(records)) {
    addValidationError(errors, collection.name, null, '$', 'EXPECTED_ARRAY');
    return null;
  }

  return records;
}

function schemaPaths(schema) {
  return new Set(Object.keys(schema.paths));
}

function validateKnownFields(collectionName, record, schema, recordIndex, errors, prefix = '') {
  if (!record || typeof record !== 'object' || Array.isArray(record) || schema.options.strict === false) {
    return;
  }

  const allowedPaths = schemaPaths(schema);
  for (const field of Object.keys(record)) {
    if (!allowedPaths.has(field)) {
      addValidationError(errors, collectionName, recordIndex, `${prefix}${field}`, 'UNMAPPED_FIELD');
    }
  }
}

function validateOrderSubdocuments(record, recordIndex, errors) {
  const collectionName = 'orders';
  const deliverySchema = Order.schema.path('deliveryDetails')?.schema;
  const itemSchema = Order.schema.path('items')?.schema;
  const paymentSchema = Order.schema.path('payment')?.schema;
  const payoutSchema = Order.schema.path('vendorPayouts')?.schema;

  if (deliverySchema) {
    validateKnownFields(
      collectionName,
      record.deliveryDetails,
      deliverySchema,
      recordIndex,
      errors,
      'deliveryDetails.',
    );
  }

  if (itemSchema && Array.isArray(record.items)) {
    record.items.forEach((item, itemIndex) => {
      validateKnownFields(
        collectionName,
        item,
        itemSchema,
        recordIndex,
        errors,
        `items.${itemIndex}.`,
      );
    });
  }

  if (paymentSchema) {
    validateKnownFields(
      collectionName,
      record.payment,
      paymentSchema,
      recordIndex,
      errors,
      'payment.',
    );
  }

  if (payoutSchema && Array.isArray(record.vendorPayouts)) {
    record.vendorPayouts.forEach((payout, payoutIndex) => {
      validateKnownFields(
        collectionName,
        payout,
        payoutSchema,
        recordIndex,
        errors,
        `vendorPayouts.${payoutIndex}.`,
      );
    });
  }
}

function checkDuplicateKeys(collection, records, field, normalize = (value) => value) {
  const seen = new Set();
  const duplicateIndexes = [];

  records.forEach((record, recordIndex) => {
    const value = record?.[field];
    if (typeof value !== 'string' || value.length === 0) {
      return;
    }

    const key = normalize(value);
    if (seen.has(key)) {
      duplicateIndexes.push(recordIndex);
    } else {
      seen.add(key);
    }
  });

  return duplicateIndexes.map((recordIndex) => ({
    collection,
    recordIndex,
    fieldPath: field,
    type: 'DUPLICATE_SOURCE_VALUE',
  }));
}

async function validateSourceCollection(collection, records, errors) {
  records.forEach((record, recordIndex) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      addValidationError(errors, collection.name, recordIndex, '$', 'EXPECTED_OBJECT');
      return;
    }

    validateKnownFields(collection.name, record, collection.Model.schema, recordIndex, errors);
    if (collection.name === 'orders') {
      validateOrderSubdocuments(record, recordIndex, errors);
    }
  });

  for (let recordIndex = 0; recordIndex < records.length; recordIndex += 1) {
    const record = records[recordIndex];
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      continue;
    }

    try {
      await new collection.Model(record).validate();
    } catch (error) {
      for (const [fieldPath, fieldError] of Object.entries(error.errors || {})) {
        addValidationError(
          errors,
          collection.name,
          recordIndex,
          fieldPath,
          fieldError.name === 'CastError' ? 'CAST' : 'SCHEMA',
        );
      }
    }
  }
}

function findSourceDuplicateErrors(sources) {
  const errors = [
    ...checkDuplicateKeys('users', sources.users, 'id'),
    ...checkDuplicateKeys('users', sources.users, 'email', (email) => email.trim().toLowerCase()),
    ...checkDuplicateKeys('products', sources.products, 'id'),
    ...checkDuplicateKeys('orders', sources.orders, 'orderId'),
  ];

  return errors;
}

function printValidationErrors(errors) {
  for (const error of errors) {
    const recordIndex = error.recordIndex === null ? '' : ` recordIndex=${error.recordIndex}`;
    console.error(
      `VALIDATION_ERROR collection=${error.collection}${recordIndex} field=${error.fieldPath} type=${error.type}`,
    );
  }
}

async function collectionCounts(session) {
  const entries = [];
  for (const { name, Model } of collections) {
    let query = Model.countDocuments({});
    if (session) {
      query = query.session(session);
    }
    entries.push([name, await query.exec()]);
  }

  return Object.fromEntries(entries);
}

function nonEmptyCollections(counts) {
  return Object.entries(counts).filter(([, count]) => count > 0);
}

function supportsTransactions(hello) {
  return Boolean(hello.setName || hello.msg === 'isdbgrid' || hello.serviceId);
}

function isTransactionUnavailable(error) {
  return [20, 303, 40573].includes(error?.code) ||
    ['IllegalOperation', 'CommandNotSupported'].includes(error?.codeName) ||
    /transaction numbers are only allowed|transactions are not supported/i.test(error?.message || '');
}

function sanitizeDiagnosticText(value) {
  return String(value)
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[REDACTED_MONGODB_URI]')
    .replace(
      /\b(passwordHash|password|passwd|pwd|token|secret|authorization|username|user)\b\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1=[REDACTED]',
    )
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\bscrypt\$[^\s"'`,;}]+/gi, '[REDACTED_PASSWORD_HASH]')
    .replace(/\{.*\}/g, '[REDACTED_OBJECT]')
    .replace(/\[.*\]/g, '[REDACTED_ARRAY]')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '[REDACTED_VALUE]');
}

function transactionErrorDetails(error, depth = 0) {
  if (depth > 4) {
    return { truncated: true };
  }

  if (typeof error === 'string') {
    return { message: sanitizeDiagnosticText(error) };
  }

  const details = {};
  for (const field of ['name', 'code', 'codeName', 'message']) {
    let value;
    try {
      value = error?.[field];
    } catch {
      value = undefined;
    }

    details[field] = value === undefined || value === null
      ? null
      : typeof value === 'number'
        ? value
        : sanitizeDiagnosticText(value);
  }

  let cause;
  try {
    cause = error?.cause;
  } catch {
    cause = undefined;
  }
  if (cause !== undefined && cause !== null) {
    details.cause = transactionErrorDetails(cause, depth + 1);
  }

  return details;
}

async function main() {
  let session;
  let migrationStatus = 'ABORTED_UNEXPECTED_ERROR';
  let importedCounts = null;

  try {
    loadEnvironment();

    const validationErrors = [];
    const sources = {};
    for (const collection of collections) {
      sources[collection.name] = await readSourceCollection(collection, validationErrors);
    }

    if (validationErrors.length === 0) {
      for (const collection of collections) {
        await validateSourceCollection(collection, sources[collection.name], validationErrors);
      }
      validationErrors.push(...findSourceDuplicateErrors(sources));
    }

    if (validationErrors.length > 0) {
      printValidationErrors(validationErrors);
      migrationStatus = 'ABORTED_VALIDATION';
      process.exitCode = 1;
      return;
    }

    for (const collection of collections) {
      console.log(`SOURCE_COUNT collection=${collection.name} count=${sources[collection.name].length}`);
    }

    try {
      await connectDB();
    } catch {
      migrationStatus = 'ABORTED_DATABASE_CONNECTION';
      process.exitCode = 1;
      return;
    }

    const initialCounts = await collectionCounts();
    const initialNonEmpty = nonEmptyCollections(initialCounts);
    if (initialNonEmpty.length > 0) {
      for (const [collection, count] of initialNonEmpty) {
        console.error(`TARGET_COLLECTION_NON_EMPTY collection=${collection} count=${count}`);
      }
      migrationStatus = 'ABORTED_TARGET_NOT_EMPTY';
      process.exitCode = 1;
      return;
    }

    let hello;
    try {
      hello = await mongoose.connection.db.admin().command({ hello: 1 });
    } catch {
      migrationStatus = 'ABORTED_TRANSACTION_CAPABILITY_CHECK';
      process.exitCode = 1;
      return;
    }

    if (!supportsTransactions(hello)) {
      migrationStatus = 'ABORTED_TRANSACTIONS_UNAVAILABLE';
      process.exitCode = 1;
      return;
    }

    try {
      await Promise.all(collections.map(({ Model }) => Model.init()));
    } catch {
      migrationStatus = 'ABORTED_INDEX_INITIALIZATION';
      process.exitCode = 1;
      return;
    }

    session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const transactionalCounts = await collectionCounts(session);
        const nonEmpty = nonEmptyCollections(transactionalCounts);
        if (nonEmpty.length > 0) {
          throw new TargetCollectionNotEmptyError(nonEmpty[0][0]);
        }

        await User.insertMany(sources.users, { session, ordered: true });
        await Product.insertMany(sources.products, { session, ordered: true });
        await Order.insertMany(sources.orders, { session, ordered: true });
      });
    } catch (error) {
      let rollbackFailed = false;
      if (session.inTransaction()) {
        try {
          await session.abortTransaction();
        } catch {
          rollbackFailed = true;
        }
      }

      if (rollbackFailed) {
        migrationStatus = 'ABORTED_ROLLBACK_FAILED';
      } else if (error instanceof TargetCollectionNotEmptyError) {
        console.error(`TARGET_COLLECTION_NON_EMPTY collection=${error.collectionName}`);
        migrationStatus = 'ABORTED_TARGET_NOT_EMPTY';
      } else if (isTransactionUnavailable(error)) {
        migrationStatus = 'ABORTED_TRANSACTIONS_UNAVAILABLE';
      } else {
        console.error(`TRANSACTION_ERROR=${JSON.stringify(transactionErrorDetails(error))}`);
        migrationStatus = 'ABORTED_TRANSACTION';
      }
      process.exitCode = 1;
      return;
    }

    importedCounts = Object.fromEntries(
      collections.map(({ name }) => [name, sources[name].length]),
    );
    migrationStatus = 'COMPLETED';
  } catch {
    migrationStatus = 'ABORTED_UNEXPECTED_ERROR';
    process.exitCode = 1;
  } finally {
    let cleanupFailed = false;
    if (session) {
      try {
        await session.endSession();
      } catch {
        cleanupFailed = true;
      }
    }

    try {
      await mongoose.disconnect();
    } catch {
      cleanupFailed = true;
    }

    if (cleanupFailed) {
      migrationStatus = migrationStatus === 'COMPLETED'
        ? 'COMPLETED_CLEANUP_FAILED'
        : 'ABORTED_CLEANUP_FAILED';
      process.exitCode = 1;
    }

    if (importedCounts) {
      for (const [collection, count] of Object.entries(importedCounts)) {
        console.log(`IMPORTED_COUNT collection=${collection} count=${count}`);
      }
    }
    console.log(`MIGRATION_STATUS=${migrationStatus}`);
  }
}

await main();
