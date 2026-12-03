import { Link } from 'react-router-dom';
import { UNCHANGEABLE_STATUSES, type OrderSummary } from '@/types/order.types';
import { StatusBadge } from '../../../components/ui/StatusBadge/StatusBadge';
import { Button } from '../../../components/ui/Button/Button';
import styles from './OrderList.module.css';

type OrderListProps = Readonly<{
  orders: OrderSummary[];
  hasFilters: boolean;
  pendingId: string | null;
  onMarkAsShipped: (orderId: string) => void;
}>;

export function OrderList({ orders, hasFilters, pendingId, onMarkAsShipped }: OrderListProps) {
  if (orders.length === 0) {
    return (
      <p className={styles.empty}>
        {hasFilters ? 'No orders match your filters.' : 'No orders yet.'}
      </p>
    );
  }

  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Customer</th>
            <th scope="col">Status</th>
            <th scope="col" className={styles.actions}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const canShip = !UNCHANGEABLE_STATUSES.includes(order.status);
            const updating = pendingId === order.id;

            return (
              <tr key={order.id}>
                <td>
                  <Link to={order.id} className={styles.id}>{order.id}</Link>
                </td>
                <td>{order.customer}</td>
                <td><StatusBadge status={order.status} /></td>
                <td className={styles.actions}>
                  {canShip && (
                    <Button
                      variant="outline"
                      size="sm"
                      loading={updating}
                      loadingText="Updating…"
                      onClick={() => onMarkAsShipped(order.id)}
                      className={styles.action}
                    >
                      Mark as shipped
                    </Button>
                  )}
                  <Link to={order.id} className={styles.view}>View Items</Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}