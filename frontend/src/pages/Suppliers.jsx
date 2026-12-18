
import ResourceManagement from '../components/management/ResourceManagement';
import { getSuppliers, addSupplier, updateSupplier, deleteSupplier } from '../services/api';
import { Users, Star, CheckCircle } from 'lucide-react';
import { useAuth } from '../services/authContext';

const api = {
  getAll: getSuppliers,
  create: addSupplier,
  update: updateSupplier,
  remove: deleteSupplier,
};

const config = {
  title: 'Supplier Management',
  singular: 'Supplier',
  description: 'Manage supplier information, ratings and relationships.',
  tableTitle: 'Registered Suppliers',
  formDescription: 'Enter supplier contact and business details.',

  searchKeys: ['supplier_code', 'supplier_name', 'contact_person', 'category', 'city', 'email'],
  statusKey: 'status',

  statusOptions: [
    { value: 'ACTIVE', label: 'Active' },
    { value: 'INACTIVE', label: 'Inactive' },
    { value: 'UNDER_REVIEW', label: 'Under Review' },
  ],

  summaryCards: [
    {
      label: 'Total Suppliers',
      icon: Users,
      calculate: (records) => records.length,
    },
    {
      label: 'Active Suppliers',
      icon: CheckCircle,
      calculate: (records) =>
        records.filter((item) => item.status === 'ACTIVE').length,
    },
    {
      label: 'Average Rating',
      icon: Star,
      calculate: (records) => {
        const rated = records.filter((item) => item.rating != null);

        if (!rated.length) return '—';

        const average = rated.reduce(
          (sum, item) => sum + Number(item.rating), 0
        ) / rated.length;

        return `${average.toFixed(1)} / 5`;
      },
    },
  ],

  columns: [
    { key: 'supplier_code', label: 'Supplier Code', primary: true },
    { key: 'supplier_name', label: 'Supplier' },
    { key: 'contact_person', label: 'Contact Person' },
    { key: 'category', label: 'Category' },
    { key: 'city', label: 'City' },
    { key: 'rating', label: 'Rating' },
    {
      key: 'status',
      label: 'Status',
      status: true,
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'INACTIVE', label: 'Inactive' },
        { value: 'UNDER_REVIEW', label: 'Under Review' },
      ],
    },
  ],

  fields: [
    { name: 'supplierCode', key: 'supplier_code', label: 'Supplier Code', required: true },
    { name: 'supplierName', key: 'supplier_name', label: 'Supplier Name', required: true },
    { name: 'contactPerson', key: 'contact_person', label: 'Contact Person' },
    { name: 'email', key: 'email', label: 'Email', type: 'email' },
    { name: 'phone', key: 'phone', label: 'Phone' },
    { name: 'category', key: 'category', label: 'Category' },
    { name: 'city', key: 'city', label: 'City' },
    { name: 'country', key: 'country', label: 'Country', defaultValue: 'India' },
    { name: 'rating', key: 'rating', label: 'Rating (0–5)', type: 'number', min: 0, max: 5, step: '0.01' },
    {
      name: 'status',
      key: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      defaultValue: 'ACTIVE',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'INACTIVE', label: 'Inactive' },
        { value: 'UNDER_REVIEW', label: 'Under Review' },
      ],
    },
  ],
};

export default function Suppliers() {
  const { hasRole } = useAuth();
  return <ResourceManagement config={config} api={api} canMutate={hasRole('ADMIN', 'OPERATIONS_MANAGER')} />;
}
