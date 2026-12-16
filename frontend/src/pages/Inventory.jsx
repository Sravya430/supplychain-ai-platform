
import ResourceManagement from '../components/management/ResourceManagement';
import { getInventory, addInventory, updateInventory, deleteInventory } from '../services/api';
import { Package, Boxes, AlertTriangle } from 'lucide-react';

const api = {
  getAll: getInventory,
  create: addInventory,
  update: updateInventory,
  remove: deleteInventory,
};

const config = {
  title: 'Inventory Management',
  singular: 'Product',
  description: 'Manage products, stock levels and warehouse inventory.',
  tableTitle: 'Product Inventory',
  formDescription: 'Enter product and stock information.',

  searchKeys: ['sku', 'product_name', 'category', 'warehouse'],
  statusKey: 'stock_status',
  statusOptions: [],

  summaryCards: [
    {
      label: 'Total Products',
      icon: Package,
      calculate: (records) => records.length,
    },
    {
      label: 'Total Stock Units',
      icon: Boxes,
      calculate: (records) =>
        records.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    },
    {
      label: 'Low Stock Items',
      icon: AlertTriangle,
      calculate: (records) =>
        records.filter((item) => Number(item.quantity) <= 50).length,
    },
  ],

  columns: [
    { key: 'sku', label: 'SKU', primary: true },
    { key: 'product_name', label: 'Product' },
    { key: 'category', label: 'Category' },
    { key: 'quantity', label: 'Quantity' },
    {
      key: 'unit_price',
      label: 'Unit Price',
      format: (value) =>
        value == null
          ? '—'
          : `₹${Number(value).toLocaleString('en-IN')}`,
    },
    { key: 'warehouse', label: 'Warehouse' },
    {
      key: 'quantity',
      label: 'Stock Status',
      format: (value) => Number(value) <= 50 ? 'Low Stock' : 'In Stock',
    },
  ],

  fields: [
    { name: 'sku', key: 'sku', label: 'SKU', required: true },
    { name: 'productName', key: 'product_name', label: 'Product Name', required: true },
    { name: 'category', key: 'category', label: 'Category' },
    { name: 'quantity', key: 'quantity', label: 'Quantity', type: 'number', min: 0, step: 1, required: true },
    { name: 'unitPrice', key: 'unit_price', label: 'Unit Price (₹)', type: 'number', min: 0, step: '0.01', required: true },
    { name: 'warehouse', key: 'warehouse', label: 'Warehouse' },
  ],
};

export default function Inventory() {
  return <ResourceManagement config={config} api={api} />;
}
