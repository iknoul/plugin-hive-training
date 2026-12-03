import type { PRIORITY, Order, OrderStatus, OrderSummary, NewOrder } from '../types';
import { graphqlRequest } from '../http/graphql-client';
import { ORDERS_QUERY, ORDER_QUERY} from '../graphql/orders/queries.ts';
import { CREATE_ORDER, UPDATE_ORDER_STATUS } from '../graphql/orders/mutations.ts'; 
import { orNull, idempotencyHeaders, fromPage, type ServerPage, type Paged } from './shared.ts';

export const fetchOrders = async (args: {
    status: OrderStatus | '';
    searchQuery: string;
    priority: PRIORITY | '';
    page: number;
    limit: number;
}): Promise<Paged<OrderSummary>> => {
	const res = await graphqlRequest<{ orders: ServerPage<OrderSummary> }>(ORDERS_QUERY, {
		status: orNull(args.status),
		search: orNull(args.searchQuery),
		priority: orNull(args.priority),
		page: args.page,
		limit: args.limit,
	});
	return fromPage(res.orders);
};

export const fetchOrderById = async (id: string): Promise<Order> => {
	const res = await graphqlRequest<{ order: Order | null }>(ORDER_QUERY, { id });
	if (!res.order) throw new Error(`Order ${id} not found`);
	return res.order;
};

export const updateOrderStatus = async (args: { id: string; status: OrderStatus }) => {
	const res = await graphqlRequest<{ updateOrderStatus: Pick<Order, 'status'> }>(UPDATE_ORDER_STATUS, args);
	return res.updateOrderStatus;
};

export const createOrder = async ({
	customer,
	items,
	priority,
	idempotencyKey,
}: NewOrder) => {
	const res = await graphqlRequest<{ createOrder: Order }>(
		CREATE_ORDER,
		{ input: { customer, items, priority } },
		{ headers: idempotencyHeaders(idempotencyKey) },
	);
	return res.createOrder;
};