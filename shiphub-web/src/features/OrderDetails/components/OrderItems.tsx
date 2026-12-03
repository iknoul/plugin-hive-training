import type { OrderItem } from '@/types';
import { StatusBadge } from '@/components/ui/StatusBadge/StatusBadge';
import { PickupHub } from '@/components/ui/PickupHub';
import styles from './OrderItems.module.css';

export function OrderItems({ items }: Readonly<{ items: OrderItem[] }>) {
  if (items.length === 0) {
    return <p className={styles.empty}>This order has no items.</p>;
  }

  const shipped = items.filter((i) => i.status === 'Shipped').length;

  return (
    <section className={styles.section} aria-labelledby="items-heading">
      <header className={styles.header}>
        <h2 id="items-heading" className={styles.heading}>Items</h2>
        <span className={styles.progress}>{shipped} of {items.length} shipped</span>
      </header>

      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Type</th>
              <th scope="col">Status</th>
              <th scope="col">Seller</th>
              <th scope="col">Pickup hub</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={`${item.item_id}-${item.seller?.name}`}>
                <td className={styles.name}>{item.name}</td>
                <td>{item.type}</td>
                <td><StatusBadge status={item.status} /></td>
                <td>{item.seller?.name}</td>
                <td><PickupHub hub={item.pickUpAdress} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}