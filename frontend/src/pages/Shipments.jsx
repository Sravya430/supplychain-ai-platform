
import ResourceManagement from '../components/management/ResourceManagement';
import { getShipments, addShipment, updateShipment, deleteShipment } from '../services/api';
import { Truck, Package, AlertTriangle } from 'lucide-react';
import { useAuth } from '../services/authContext';

const api = {
  getAll: getShipments,
  create: addShipment,
  update: updateShipment,
  remove: deleteShipment,
};

const config = {
  title: 'Shipment Management',
  singular: 'Shipment',
  description: 'Track shipments, carriers and delivery progress.',
  tableTitle: 'Shipment Records',
  formDescription: 'Enter the shipment and delivery details.',

  searchKeys: ['tracking_number', 'sku', 'product_name', 'origin', 'destination', 'carrier'],
  statusKey: 'status',

  statusOptions: [
    { value: 'PENDING', label: 'Pending' },
    { value: 'IN_TRANSIT', label: 'In Transit' },
    { value: 'DELIVERED', label: 'Delivered' },
    { value: 'DELAYED', label: 'Delayed' },
  ],

  summaryCards: [
    {
      label: 'Total Shipments',
      icon: Package,
      calculate: (records) => records.length,
    },
    {
      label: 'In Transit',
      icon: Truck,
      calculate: (records) =>
        records.filter((item) => item.status === 'IN_TRANSIT').length,
    },
    {
      label: 'Delayed Shipments',
      icon: AlertTriangle,
      calculate: (records) =>
        records.filter((item) => item.status === 'DELAYED').length,
    },
  ],

  columns: [
    { key: 'tracking_number', label: 'Tracking Number', primary: true },
    { key: 'product_name', label: 'Product' },
    { key: 'quantity', label: 'Quantity' },
    { key: 'origin', label: 'Origin' },
    { key: 'destination', label: 'Destination' },
    { key: 'carrier', label: 'Carrier' },
    {
      key: 'status',
      label: 'Status',
      status: true,
      options: [
        { value: 'PENDING', label: 'Pending' },
        { value: 'IN_TRANSIT', label: 'In Transit' },
        { value: 'DELIVERED', label: 'Delivered' },
        { value: 'DELAYED', label: 'Delayed' },
      ],
    },
    {
      key: 'estimated_delivery',
      label: 'Estimated Delivery',
      format: (value) => value
        ? String(value).slice(0, 10)
        : '—',
    },
  ],

  fields: [
    { name: 'trackingNumber', key: 'tracking_number', label: 'Tracking Number', required: true },
    { name: 'sku', key: 'sku', label: 'Product SKU', required: true },
    { name: 'productName', key: 'product_name', label: 'Product Name', required: true },
    { name: 'quantity', key: 'quantity', label: 'Quantity', type: 'number', min: 1, step: 1, required: true },
    { name: 'origin', key: 'origin', label: 'Origin', required: true },
    { name: 'destination', key: 'destination', label: 'Destination', required: true },
    { name: 'carrier', key: 'carrier', label: 'Carrier' },
    {
      name: 'status',
      key: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      defaultValue: 'PENDING',
      options: [
        { value: 'PENDING', label: 'Pending' },
        { value: 'IN_TRANSIT', label: 'In Transit' },
        { value: 'DELIVERED', label: 'Delivered' },
        { value: 'DELAYED', label: 'Delayed' },
      ],
    },
    {
      name: 'estimatedDelivery',
      key: 'estimated_delivery',
      label: 'Estimated Delivery',
      type: 'date',
    },
  ],
};

export default function Shipments() {
  const { hasRole } = useAuth();
  return <ResourceManagement config={config} api={api} canMutate={hasRole('ADMIN', 'OPERATIONS_MANAGER')} />;
}
