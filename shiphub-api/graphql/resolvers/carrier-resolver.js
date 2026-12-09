import { requireRole } from '../../authorization/guards.js';
import { purchaseShippingLabel } from '../../services/carrier-booking.service.js';
// import { refreshShipmentTracking } from '../../services/carrier-tracking.service.js';

import {
    getShippingRatesForItem,
} from '../../services/shipping-rate.service.js';
import { validateReqBody } from '../../validators/req-body.validator.js';

export const carrierResolvers = {
    Query: {
        carrierShipment: async (_, { id }, ctx) => {
            requireRole(ctx, ['SELLER']);
            validateReqBody({ id })

            /* upcoming task**/
            
            // return getCarrierShipmentById({
            //     shipmentId: id,
            //     sellerId: ctx.user.sellerId,
            // });
            return ({})
        },

        carrierShipmentByItem: async (_, { itemId }, ctx) => {
            requireRole(ctx, ['SELLER']);
            validateReqBody({ itemId })

            /* upcoming task**/

            // return getCarrierShipmentByItem({
            //     itemId,
            //     sellerId: ctx.user.sellerId,
            // });
        },
    }, 

    Mutation: {
        getShippingRates: async (_, { input }, ctx) => {
            requireRole(ctx, ['SELLER']);
            validateReqBody({ input })
        
            return await getShippingRatesForItem({
                itemId: input.itemId,
                sellerId: ctx.user.sellerId,
            });
        },

        purchaseShippingLabel: async (_, { input }, ctx) => {
            requireRole(ctx, ['SELLER']);
            validateReqBody({ input })

            return await purchaseShippingLabel({
                quoteId: input.quoteId,
                idempotencyKey: input.idempotencyKey,
                sellerId: ctx.user.sellerId,
            });
        },

        // refreshShipmentTracking: async (_, { shipmentId }, ctx) => {
        //     requireRole(ctx, ['SELLER']);

        //     return refreshShipmentTracking({
        //         shipmentId,
        //         sellerId: ctx.user.sellerId,
        //     });
        // },
    },
};