import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSchema } from 'graphql';
import { orderResolvers } from '../modules/orders/index.js';
import { ItemResolvers } from '../modules/items/index.js';
import { SellerResolver } from './resolvers/seller-resolver.js';
import { carrierResolvers } from '../modules/carriers/index.js';
import { shipmentResolvers } from './resolvers/shipment-resolver.js';
import { mergeResolvers } from '../utils/merge-resolvers.js';

const schemaPath = new URL('./schema/schema.graphql', import.meta.url);
const schemaText = readFileSync(fileURLToPath(schemaPath), 'utf8');
const schema = buildSchema(schemaText);

const resolvers = mergeResolvers(
  orderResolvers,
  ItemResolvers,
  SellerResolver,
  carrierResolvers,
  shipmentResolvers
);

for (const [typeName, fields] of Object.entries(resolvers)) {
    const graphqlType = schema.getType(typeName);

    if (!graphqlType) {
        throw new Error(`GraphQL type not found: ${typeName}`);
    }

    for (const [fieldName, resolve] of Object.entries(fields)) {
        const field = graphqlType.getFields()[fieldName];

        if (!field) {
            throw new Error(`GraphQL field not found: ${typeName}.${fieldName}`);
        }

        field.resolve = resolve;
    }
}


export { schema as buildedSchema };