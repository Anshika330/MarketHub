import { useCallback, useState } from 'react';
import VendorShell from '../components/vendor/VendorShell';
import { useAuth } from '../context/AuthContext';
import { fetchVendorOrders, updateOrderStatus } from '../services/orderApi';
import { useAsyncData } from '../hooks/useAsyncData';

const orderStatuses = ['Placed', 'Processing', 'Shipped', 'Delivered'];

function formatPrice(price) {
  return `₹${price.toLocaleString('en-IN')}`;
}

function VendorOrdersPage() {
  const { currentUser } = useAuth();
  const [actionError, setActionError] = useState('');
  const [savingOrderId, setSavingOrderId] = useState('');

  const loadOrders = useCallback(
    (signal) => fetchVendorOrders(currentUser.id, { signal }),
    [currentUser.id],
  );
  const {
    data: orders = [],
    isLoading,
    error: loadError,
    retry: loadOrdersAgain,
  } = useAsyncData(loadOrders, []);

  const handleStatusChange = async (orderId, status) => {
    setSavingOrderId(orderId);
    setActionError('');
    try {
      await updateOrderStatus(orderId, status);
      loadOrdersAgain();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSavingOrderId('');
    }
  };

  return (
    <VendorShell title="Vendor orders" description="Review and fulfil orders that contain your products.">
      {(loadError || actionError) && (
        <div className="save-error" role="alert">
          <p>{actionError || loadError.message}</p>
          {loadError && <button className="outline-button" type="button" onClick={loadOrdersAgain}>Retry</button>}
        </div>
      )}
      {isLoading ? (
        <div className="shop-status" role="status"><span className="loading-spinner" /><p>Loading vendor orders...</p></div>
      ) : orders.length === 0 ? (
        <div className="vendor-empty-state"><h2>No vendor orders yet</h2><p>Orders containing your products will appear here.</p></div>
      ) : (
        <div className="vendor-orders-list">
          {orders.map((order) => (
            <article className="vendor-order-card" key={order.orderId}>
              <div className="vendor-order-header">
                <div><span>Order ID</span><strong>{order.orderId}</strong></div>
                <div><span>Date</span><strong>{new Date(order.date).toLocaleDateString('en-IN')}</strong></div>
                <div><span>Vendor total</span><strong>{formatPrice(order.vendorSubtotal)}</strong></div>
                <label>
                  <span>Status</span>
                  <select value={order.status} disabled={savingOrderId === order.orderId} onChange={(event) => handleStatusChange(order.orderId, event.target.value)}>
                    {orderStatuses.map((status) => <option key={status}>{status}</option>)}
                  </select>
                </label>
              </div>
              <div className="vendor-order-items">
                {order.items.map((item) => (
                  <div key={item.productId}><strong>{item.name}</strong><span>Qty {item.quantity} · {item.vendor}</span><b>{formatPrice(item.subtotal)}</b></div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </VendorShell>
  );
}

export default VendorOrdersPage;
