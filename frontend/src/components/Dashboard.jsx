import React, { useState, useEffect } from 'react';
import axios from 'axios';
import '../styles/Dashboard.css';
import { API_URL } from '../config';

// Total Vista CAREs budget
const TOTAL_BUDGET = 2580187.75;

// Month-by-month schedule generated from the step-down phases
const buildMonthlyBreakdown = (phases, monthlyRent) => {
  const rent = parseFloat(monthlyRent) || 0;
  const breakdown = [];
  let monthCounter = 1;

  (phases || []).forEach((phase, idx) => {
    for (let i = 0; i < phase.months; i++) {
      const assistance = rent * (phase.percentage / 100);

      breakdown.push({
        month: monthCounter,
        phase: phase.name || `Phase ${idx + 1}`,
        percentage: phase.percentage,
        rent,
        assistance,
        clientPays: rent - assistance
      });

      monthCounter++;
    }
  });

  return breakdown;
};

// Amount due for one month: its own override (e.g. month 1 with deposit/fees) or the base rent
const getRowRent = (month, monthlyRent) => {
  const rowRent = parseFloat(month.rent);
  return Number.isFinite(rowRent) ? rowRent : (parseFloat(monthlyRent) || 0);
};

// Lease dates are calendar dates with no time. Show them in UTC so a lease starting
// 2/1 doesn't display as 1/31 in Pacific time
const formatLeaseDate = (dateStr) =>
  dateStr ? new Date(dateStr).toLocaleDateString(undefined, { timeZone: 'UTC' }) : 'N/A';

// Keep a saved breakdown (including per-month overrides) unless it is missing
// or no longer matches the number of months in the phases
const hasUsableBreakdown = (app) => {
  if (!app.monthlyBreakdown || app.monthlyBreakdown.length === 0) return false;
  if (!app.phases || app.phases.length === 0) return true;
  const phaseMonths = app.phases.reduce((sum, phase) => sum + (parseInt(phase.months) || 0), 0);
  return app.monthlyBreakdown.length === phaseMonths;
};

// Total Assistance Requested = rental + security deposit (if included) + pro-rated + furniture
const calculateTotalAssistance = (app) => {
  const rental = app.monthlyBreakdown && app.monthlyBreakdown.length > 0
    ? app.monthlyBreakdown.reduce((sum, m) => sum + (parseFloat(m.assistance) || 0), 0)
    : parseFloat(app.totalRentalAssistance) || 0;
  const security = app.includeSecurityDeposit === 'Yes' ? (parseFloat(app.securityDeposit) || 0) : 0;
  const prorated = parseFloat(app.proratedAmount) || 0;
  const furniture = parseFloat(app.furnitureAmount) || 0;
  return rental + security + prorated + furniture;
};

function Dashboard() {
  const [applications, setApplications] = useState([]);
  const [filteredApplications, setFilteredApplications] = useState([]);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [statistics, setStatistics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showReportPreview, setShowReportPreview] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [applicationToDelete, setApplicationToDelete] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingApplication, setEditingApplication] = useState(null);
  const [editFormData, setEditFormData] = useState({});
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [expandedBudgetApp, setExpandedBudgetApp] = useState(null);
  const [budgetEditData, setBudgetEditData] = useState(null);
  const [showFurnitureModal, setShowFurnitureModal] = useState(false);
  const [editingFurnitureAppId, setEditingFurnitureAppId] = useState(null);
  const [furnitureEditValue, setFurnitureEditValue] = useState('');
  const [furniturePopupApp, setFurniturePopupApp] = useState(null);
  const [furniturePopupValue, setFurniturePopupValue] = useState('');
  const [showReferralsModal, setShowReferralsModal] = useState(false);
  const [referralsData, setReferralsData] = useState([]);
  const [referralsDateFilter, setReferralsDateFilter] = useState({ dateFrom: '', dateTo: '' });

  // Filter state
  const [filters, setFilters] = useState({
    status: 'all',
    agency: '',
    searchTerm: '',
    minIncome: '',
    maxIncome: '',
    householdSize: '',
    minAmount: '',
    maxAmount: '',
    dateFrom: '',
    dateTo: ''
  });

  // Checkboxes for custom reporting
  const [reportFields, setReportFields] = useState({
    applicantName: true,
    agencyName: true,
    status: true,
    submittedDate: true,
    totalAssistanceRequested: true,
    proratedAmount: false,
    currentIncome: false,
    householdSize: false,
    monthlyRent: false,
    caseManagerName: false,
    landlordName: false
  });

  useEffect(() => {
    fetchApplications();
    fetchStatistics();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [filters, applications]);

  const fetchApplications = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_URL}/applications`);
      setApplications(response.data);
      setFilteredApplications(response.data);
    } catch (error) {
      console.error('Error fetching applications:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/statistics`);
      setStatistics(response.data);
    } catch (error) {
      console.error('Error fetching statistics:', error);
    }
  };

  const fetchReferrals = async (dateFrom = '', dateTo = '') => {
    try {
      let url = `${API_URL}/referrals`;
      if (dateFrom && dateTo) {
        url += `?dateFrom=${dateFrom}&dateTo=${dateTo}`;
      }
      const response = await axios.get(url);
      setReferralsData(response.data);
    } catch (error) {
      console.error('Error fetching referrals:', error);
    }
  };

  const openReferralsModal = () => {
    fetchReferrals();
    setShowReferralsModal(true);
  };

  const handleReferralsDateFilter = () => {
    fetchReferrals(referralsDateFilter.dateFrom, referralsDateFilter.dateTo);
  };

  const clearReferralsDateFilter = () => {
    setReferralsDateFilter({ dateFrom: '', dateTo: '' });
    fetchReferrals();
  };

  const applyFilters = () => {
    let filtered = [...applications];

    // Status filter
    if (filters.status !== 'all') {
      filtered = filtered.filter(app => app.status === filters.status);
    }

    // Agency filter
    if (filters.agency) {
      filtered = filtered.filter(app =>
        app.agencyName?.toLowerCase().includes(filters.agency.toLowerCase())
      );
    }

    // Search term (searches multiple fields)
    if (filters.searchTerm) {
      const term = filters.searchTerm.toLowerCase();
      filtered = filtered.filter(app =>
        app.applicantName?.toLowerCase().includes(term) ||
        app.applicationId?.toLowerCase().includes(term) ||
        app.agencyName?.toLowerCase().includes(term) ||
        app.caseManagerName?.toLowerCase().includes(term)
      );
    }

    // Income range
    if (filters.minIncome) {
      filtered = filtered.filter(app =>
        parseFloat(app.currentIncome) >= parseFloat(filters.minIncome)
      );
    }
    if (filters.maxIncome) {
      filtered = filtered.filter(app =>
        parseFloat(app.currentIncome) <= parseFloat(filters.maxIncome)
      );
    }

    // Household size
    if (filters.householdSize) {
      filtered = filtered.filter(app =>
        parseInt(app.householdSize) === parseInt(filters.householdSize)
      );
    }

    // Assistance amount range
    if (filters.minAmount) {
      filtered = filtered.filter(app =>
        parseFloat(app.totalAssistanceRequested) >= parseFloat(filters.minAmount)
      );
    }
    if (filters.maxAmount) {
      filtered = filtered.filter(app =>
        parseFloat(app.totalAssistanceRequested) <= parseFloat(filters.maxAmount)
      );
    }

    // Date range
    if (filters.dateFrom) {
      filtered = filtered.filter(app =>
        new Date(app.submittedDate) >= new Date(filters.dateFrom)
      );
    }
    if (filters.dateTo) {
      filtered = filtered.filter(app =>
        new Date(app.submittedDate) <= new Date(filters.dateTo)
      );
    }

    setFilteredApplications(filtered);
  };

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters(prev => ({ ...prev, [name]: value }));
  };

  const clearFilters = () => {
    setFilters({
      status: 'all',
      agency: '',
      searchTerm: '',
      minIncome: '',
      maxIncome: '',
      householdSize: '',
      minAmount: '',
      maxAmount: '',
      dateFrom: '',
      dateTo: ''
    });
  };

  const updateApplicationStatus = async (id, status, reviewedBy = 'Admin') => {
    try {
      await axios.patch(`${API_URL}/applications/${id}/status`, {
        status,
        reviewedBy
      });
      fetchApplications();
      fetchStatistics();
      alert(`Application ${status} successfully!`);
    } catch (error) {
      console.error('Error updating application:', error);
      alert('Failed to update application status');
    }
  };

  const viewApplication = (app) => {
    // Rebuild from phases only if the saved breakdown is missing or out of sync
    const appCopy = { ...app };
    if (appCopy.phases && appCopy.phases.length > 0 && !hasUsableBreakdown(appCopy)) {
      appCopy.monthlyBreakdown = buildMonthlyBreakdown(appCopy.phases, appCopy.monthlyRent);
    }

    setSelectedApplication(appCopy);
    if (app.status === 'pending') {
      updateApplicationStatus(app.id, 'viewed');
    }
  };

  const closeDetail = () => {
    setSelectedApplication(null);
  };

  const confirmDelete = (app) => {
    setApplicationToDelete(app);
    setShowDeleteConfirm(true);
  };

  const cancelDelete = () => {
    setApplicationToDelete(null);
    setShowDeleteConfirm(false);
  };

  const deleteApplication = async () => {
    if (!applicationToDelete) return;

    try {
      await axios.delete(`${API_URL}/applications/${applicationToDelete.id}`);
      await fetchApplications();
      await fetchStatistics();
      setShowDeleteConfirm(false);
      setApplicationToDelete(null);
      alert('Application deleted successfully');
    } catch (error) {
      console.error('Error deleting application:', error);
      alert('Failed to delete application. Please try again.');
    }
  };

  const openEditModal = (app) => {
    setEditingApplication(app);

    // Rebuild from phases only if the saved breakdown is missing or out of sync,
    // so per-month edits survive reopening
    const appCopy = { ...app };
    if (appCopy.phases && appCopy.phases.length > 0 && !hasUsableBreakdown(appCopy)) {
      appCopy.monthlyBreakdown = buildMonthlyBreakdown(appCopy.phases, appCopy.monthlyRent);
    }

    if (appCopy.monthlyBreakdown && appCopy.monthlyBreakdown.length > 0) {
      appCopy.totalRentalAssistance = appCopy.monthlyBreakdown.reduce((sum, m) => sum + (parseFloat(m.assistance) || 0), 0);
      appCopy.totalMonths = appCopy.monthlyBreakdown.length;
      appCopy.totalAssistanceRequested = calculateTotalAssistance(appCopy);
    }

    setEditFormData(appCopy);
    setShowEditModal(true);
  };

  const closeEditModal = () => {
    setEditingApplication(null);
    setEditFormData({});
    setShowEditModal(false);
  };

  const handleEditChange = (field, value) => {
    setEditFormData(prev => {
      const updated = { ...prev, [field]: value };

      // Changing the phases or rent rebuilds the monthly schedule (discarding per-month overrides)
      if (field === 'phases' || field === 'monthlyRent') {
        const phases = field === 'phases' ? value : updated.phases;
        if (phases && phases.length > 0) {
          updated.monthlyBreakdown = buildMonthlyBreakdown(phases, updated.monthlyRent);
          updated.totalMonths = updated.monthlyBreakdown.length;
        }
      }

      // Anything that feeds the total keeps it in sync
      const totalInputs = [
        'phases', 'monthlyRent', 'monthlyBreakdown', 'securityDeposit',
        'includeSecurityDeposit', 'proratedAmount', 'furnitureAmount'
      ];
      if (totalInputs.includes(field)) {
        if (updated.monthlyBreakdown && updated.monthlyBreakdown.length > 0) {
          updated.totalRentalAssistance = updated.monthlyBreakdown.reduce((sum, m) => sum + (parseFloat(m.assistance) || 0), 0);
        }
        if (field === 'securityDeposit' || field === 'includeSecurityDeposit') {
          updated.securityAmount = updated.includeSecurityDeposit === 'Yes' ? (parseFloat(updated.securityDeposit) || 0) : 0;
        }
        updated.totalAssistanceRequested = calculateTotalAssistance(updated);
      }

      return updated;
    });
  };

  const saveEditedApplication = async () => {
    if (!editingApplication) return;

    try {
      // Recalculate totals before saving
      let totalRentalAssistance = 0;
      let totalMonths = 0;

      // Calculate from monthlyBreakdown if available
      if (editFormData.monthlyBreakdown && editFormData.monthlyBreakdown.length > 0) {
        totalRentalAssistance = editFormData.monthlyBreakdown.reduce(
          (sum, month) => sum + (parseFloat(month.assistance) || 0), 0
        );
        totalMonths = editFormData.monthlyBreakdown.length;
      }
      // Otherwise calculate from phases
      else if (editFormData.phases && editFormData.phases.length > 0) {
        const rent = parseFloat(editFormData.monthlyRent) || 0;
        editFormData.phases.forEach(phase => {
          const assistancePerMonth = rent * (phase.percentage / 100);
          totalRentalAssistance += assistancePerMonth * phase.months;
          totalMonths += phase.months;
        });
      }

      // Calculate security amount - sanitize to handle NaN
      const securityDeposit = parseFloat(editFormData.securityDeposit) || 0;
      const securityAmount = editFormData.includeSecurityDeposit === 'Yes' ? securityDeposit : 0;

      // Pro-rated first-month rent is added to the total Vista CAREs subsidy
      const proratedAmount = parseFloat(editFormData.proratedAmount) || 0;

      // Furniture money counts toward the total
      const furnitureAmount = parseFloat(editFormData.furnitureAmount) || 0;

      // Calculate total assistance requested
      const totalAssistanceRequested = totalRentalAssistance + securityAmount + proratedAmount + furnitureAmount;

      // Update editFormData with recalculated values
      // Explicitly include securityDeposit to ensure it's saved properly (handles NaN case)
      const updatedData = {
        ...editFormData,
        securityDeposit,
        proratedAmount,
        furnitureAmount,
        totalMonths,
        totalRentalAssistance,
        securityAmount,
        totalAssistanceRequested
      };

      // Debug logging
      console.log('=== SAVE DEBUG ===');
      console.log('editFormData.securityDeposit:', editFormData.securityDeposit);
      console.log('Calculated securityDeposit:', securityDeposit);
      console.log('Calculated securityAmount:', securityAmount);
      console.log('Calculated totalAssistanceRequested:', totalAssistanceRequested);
      console.log('Full updatedData being sent:', updatedData);

      const response = await axios.put(`${API_URL}/applications/${editingApplication.id}`, updatedData);

      console.log('Response from server:', response.data);
      console.log('Response securityAmount:', response.data.securityAmount);
      console.log('Response securityDeposit:', response.data.securityDeposit);
      console.log('Response totalAssistanceRequested:', response.data.totalAssistanceRequested);

      // Store the updated application data
      const updatedApp = response.data;

      await fetchApplications();
      await fetchStatistics();

      // Always update selectedApplication with the response data after fetching
      // Use loose equality to handle number/string ID mismatches
      if (selectedApplication && String(selectedApplication.id) === String(editingApplication.id)) {
        setSelectedApplication(updatedApp);
        console.log('Updated selectedApplication with:', updatedApp);
      }

      closeEditModal();
      alert('Application updated successfully');
    } catch (error) {
      console.error('Error updating application:', error);
      alert('Failed to update application. Please try again.');
    }
  };

  // Every approved dollar: monthly rental assistance + first month total (incl. deposit)
  // + pro-rated + furniture (see calculateTotalAssistance)
  const sumApprovedTotals = (apps) =>
    apps.filter(app => app.status === 'approved')
      .reduce((sum, app) => sum + calculateTotalAssistance(app), 0);

  // Approved dollars within the current filters
  const calculateTotalSubsidizedDollars = () => sumApprovedTotals(filteredApplications);

  // Total approved across ALL applications (not filtered)
  const totalApproved = sumApprovedTotals(applications);

  // Calculate furniture money spent from ALL approved applications
  const calculateFurnitureSpent = () => {
    const approvedApps = applications.filter(app => app.status === 'approved');

    let total = 0;
    approvedApps.forEach(app => {
      total += parseFloat(app.furnitureAmount) || 0;
    });

    return total;
  };

  const furnitureSpent = calculateFurnitureSpent();
  // Budget spent = total approved (already includes furniture, deposit, pro-rated)
  const budgetSpent = totalApproved;
  const budgetRemaining = TOTAL_BUDGET - budgetSpent;
  const budgetPercentUsed = (budgetSpent / TOTAL_BUDGET) * 100;

  // Get approved applications with their full committed amounts for the budget modal
  const getApprovedApplicationsWithAmounts = () => {
    return applications
      .filter(app => app.status === 'approved')
      .map(app => ({ ...app, assistanceAmount: calculateTotalAssistance(app) }))
      .sort((a, b) => new Date(b.approvalDate || b.submittedDate) - new Date(a.approvalDate || a.submittedDate));
  };

  // Get approved applications with furniture amounts for the furniture money modal
  const getApprovedApplicationsWithFurnitureAmounts = () => {
    return applications
      .filter(app => app.status === 'approved' && (parseFloat(app.furnitureAmount) || 0) > 0)
      .map(app => ({ ...app, furnitureAmount: parseFloat(app.furnitureAmount) || 0 }))
      .sort((a, b) => new Date(b.approvalDate || b.submittedDate) - new Date(a.approvalDate || a.submittedDate));
  };

  // Start inline edit of a furniture amount
  const startEditFurnitureAmount = (app) => {
    setEditingFurnitureAppId(app.id);
    setFurnitureEditValue(app.furnitureAmount || 0);
  };

  const cancelEditFurnitureAmount = () => {
    setEditingFurnitureAppId(null);
    setFurnitureEditValue('');
  };

  // Save an edited furniture amount
  const saveFurnitureAmount = async (appId) => {
    try {
      const furnitureAmount = parseFloat(furnitureEditValue) || 0;
      const app = applications.find(a => a.id === appId);
      await axios.put(`${API_URL}/applications/${appId}`, {
        furnitureAmount,
        totalAssistanceRequested: calculateTotalAssistance({ ...app, furnitureAmount })
      });

      await fetchApplications();
      await fetchStatistics();

      setEditingFurnitureAppId(null);
      setFurnitureEditValue('');
    } catch (error) {
      console.error('Error saving furniture amount:', error);
      alert('Failed to save furniture amount. Please try again.');
    }
  };

  // Quick-add popup: open/close/save a furniture amount for a single client
  const openFurniturePopup = (app) => {
    setFurniturePopupApp(app);
    setFurniturePopupValue(app.furnitureAmount || '');
  };

  const closeFurniturePopup = () => {
    setFurniturePopupApp(null);
    setFurniturePopupValue('');
  };

  const saveFurniturePopupAmount = async () => {
    if (!furniturePopupApp) return;

    try {
      const furnitureAmount = parseFloat(furniturePopupValue) || 0;
      await axios.put(`${API_URL}/applications/${furniturePopupApp.id}`, {
        furnitureAmount,
        totalAssistanceRequested: calculateTotalAssistance({ ...furniturePopupApp, furnitureAmount })
      });

      await fetchApplications();
      await fetchStatistics();

      closeFurniturePopup();
    } catch (error) {
      console.error('Error saving furniture amount:', error);
      alert('Failed to save furniture amount. Please try again.');
    }
  };

  // Toggle expand/collapse for budget editing
  const toggleBudgetExpand = (app) => {
    if (expandedBudgetApp === app.id) {
      setExpandedBudgetApp(null);
      setBudgetEditData(null);
    } else {
      setExpandedBudgetApp(app.id);
      // Create a deep copy of the monthly breakdown for editing
      setBudgetEditData({
        id: app.id,
        monthlyBreakdown: app.monthlyBreakdown ? JSON.parse(JSON.stringify(app.monthlyBreakdown)) : [],
        monthlyRent: app.monthlyRent || 0
      });
    }
  };

  // Handle changes to the monthly breakdown in budget modal
  const handleBudgetBreakdownChange = (index, field, value) => {
    if (!budgetEditData) return;

    const newBreakdown = [...budgetEditData.monthlyBreakdown];
    const numValue = parseFloat(value) || 0;

    const rent = getRowRent(newBreakdown[index], budgetEditData.monthlyRent);

    if (field === 'rent') {
      // New amount due for this month: re-split it by the phase percentage
      const assistance = numValue * ((parseFloat(newBreakdown[index].percentage) || 0) / 100);
      newBreakdown[index] = { ...newBreakdown[index], rent: numValue, assistance, clientPays: numValue - assistance };
    } else if (field === 'assistance') {
      // Recalculate client pays based on rent
      newBreakdown[index] = { ...newBreakdown[index], assistance: numValue, clientPays: rent - numValue };
    } else if (field === 'clientPays') {
      // Recalculate assistance based on rent
      newBreakdown[index] = { ...newBreakdown[index], clientPays: numValue, assistance: rent - numValue };
    }

    setBudgetEditData(prev => ({ ...prev, monthlyBreakdown: newBreakdown }));
  };

  // Calculate the edited total for preview
  const calculateEditedTotal = () => {
    if (!budgetEditData || !budgetEditData.monthlyBreakdown) return 0;
    return budgetEditData.monthlyBreakdown.reduce((sum, month) => sum + (month.assistance || 0), 0);
  };

  // Save budget changes
  const saveBudgetChanges = async () => {
    if (!budgetEditData) return;

    try {
      const totalAssistance = calculateEditedTotal();
      const app = applications.find(a => a.id === budgetEditData.id);

      await axios.put(`${API_URL}/applications/${budgetEditData.id}`, {
        monthlyBreakdown: budgetEditData.monthlyBreakdown,
        totalRentalAssistance: totalAssistance,
        totalAssistanceRequested: calculateTotalAssistance({
          ...app,
          monthlyBreakdown: budgetEditData.monthlyBreakdown
        })
      });

      await fetchApplications();
      await fetchStatistics();

      setExpandedBudgetApp(null);
      setBudgetEditData(null);

      alert('Budget updated successfully!');
    } catch (error) {
      console.error('Error saving budget changes:', error);
      alert('Failed to save changes. Please try again.');
    }
  };

  const generateReportPreview = () => {
    const headers = Object.keys(reportFields)
      .filter(key => reportFields[key])
      .map(key => ({
        key,
        label: key.replace(/([A-Z])/g, ' $1').trim()
      }));

    const rows = filteredApplications.map(app => {
      const row = {};
      Object.keys(reportFields).forEach(key => {
        if (reportFields[key]) {
          let value = app[key] || '';
          if (key === 'submittedDate' && value) {
            value = new Date(value).toLocaleDateString();
          }
          if (key === 'totalAssistanceRequested' || key === 'proratedAmount' || key === 'currentIncome' || key === 'monthlyRent') {
            value = `$${parseFloat(value || 0).toFixed(2)}`;
          }
          row[key] = value;
        }
      });
      return row;
    });

    const totalSubsidized = calculateTotalSubsidizedDollars();

    setPreviewData({ headers, rows, totalSubsidized });
    setShowReportPreview(true);
  };

  const exportToCSV = () => {
    const headers = Object.keys(reportFields)
      .filter(key => reportFields[key])
      .map(key => key.replace(/([A-Z])/g, ' $1').trim());

    const rows = filteredApplications.map(app => {
      const row = [];
      Object.keys(reportFields).forEach(key => {
        if (reportFields[key]) {
          let value = app[key] || '';
          if (key === 'submittedDate' && value) {
            value = new Date(value).toLocaleDateString();
          }
          if (key === 'totalAssistanceRequested' || key === 'proratedAmount' || key === 'currentIncome' || key === 'monthlyRent') {
            value = `$${parseFloat(value || 0).toFixed(2)}`;
          }
          row.push(value);
        }
      });
      return row;
    });

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `erf3-applications-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  const printApplication = (app) => {
    const printWindow = window.open('about:blank', '_blank', 'width=800,height=600');

    if (!printWindow) {
      alert('Unable to open print window. Please allow popups for this site and try again.');
      return;
    }

    // Calculate totals from monthly breakdown
    let totalVistaCares = 0;
    let totalClientPays = 0;
    if (app.monthlyBreakdown && app.monthlyBreakdown.length > 0) {
      totalVistaCares = app.monthlyBreakdown.reduce((sum, month) => sum + (month.assistance || 0), 0);
      totalClientPays = app.monthlyBreakdown.reduce((sum, month) => sum + (month.clientPays || 0), 0);
    } else {
      totalVistaCares = parseFloat(app.totalRentalAssistance || 0);
    }

    const formatDate = (dateStr) => {
      if (!dateStr) return 'N/A';
      return new Date(dateStr).toLocaleDateString();
    };

    const formatCurrency = (amount) => {
      return '$' + parseFloat(amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Vista CAREs Application - ${app.applicationId}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: Arial, sans-serif;
            font-size: 11px;
            line-height: 1.4;
            color: #333;
            padding: 20px;
          }
          .header {
            text-align: center;
            border-bottom: 3px solid #1e3a5f;
            padding-bottom: 15px;
            margin-bottom: 20px;
          }
          .header h1 {
            color: #1e3a5f;
            font-size: 24px;
            margin-bottom: 5px;
          }
          .header .app-id {
            font-size: 14px;
            color: #666;
          }
          .header .status {
            display: inline-block;
            padding: 4px 12px;
            border-radius: 4px;
            font-weight: bold;
            text-transform: uppercase;
            font-size: 12px;
            margin-top: 8px;
          }
          .status.approved { background: #dcfce7; color: #166534; }
          .status.denied { background: #fee2e2; color: #991b1b; }
          .status.pending { background: #fef3c7; color: #92400e; }
          .status.viewed { background: #dbeafe; color: #1e40af; }

          .section {
            margin-bottom: 15px;
            page-break-inside: avoid;
          }
          .section h2 {
            background: #1e3a5f;
            color: white;
            padding: 6px 12px;
            font-size: 13px;
            margin-bottom: 8px;
          }
          .section-content {
            padding: 8px 12px;
            border: 1px solid #e5e7eb;
            border-top: none;
          }

          .grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 6px 20px;
          }
          .grid-item {
            display: flex;
          }
          .grid-item strong {
            min-width: 140px;
            color: #374151;
          }
          .grid-item span {
            flex: 1;
          }

          .financial-summary {
            background: #f0f9ff;
            border: 2px solid #3b82f6;
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 15px;
          }
          .financial-summary h2 {
            background: none;
            color: #1e40af;
            padding: 0 0 8px 0;
            border-bottom: 1px solid #3b82f6;
            margin-bottom: 10px;
          }
          .financial-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 10px;
            text-align: center;
          }
          .financial-item .label { font-size: 10px; color: #6b7280; }
          .financial-item .value { font-size: 16px; font-weight: bold; }
          .financial-item .value.green { color: #059669; }
          .financial-item .value.red { color: #dc2626; }
          .financial-item .value.blue { color: #1e40af; }

          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10px;
            margin-top: 8px;
          }
          th, td {
            border: 1px solid #d1d5db;
            padding: 5px 8px;
            text-align: left;
          }
          th {
            background: #f3f4f6;
            font-weight: bold;
          }
          .text-right { text-align: right; }
          tfoot td {
            font-weight: bold;
            background: #f3f4f6;
          }

          .narrative {
            white-space: pre-wrap;
            background: #f9fafb;
            padding: 8px;
            border-radius: 4px;
            border: 1px solid #e5e7eb;
          }

          .print-footer {
            margin-top: 30px;
            padding-top: 15px;
            border-top: 1px solid #d1d5db;
            text-align: center;
            font-size: 10px;
            color: #6b7280;
          }

          @media print {
            body { padding: 0; }
            .section { page-break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>Vista CAREs Rental Assistance Application</h1>
          <div class="app-id">Application ID: ${app.applicationId}</div>
          <div class="status ${app.status}">${app.status}</div>
        </div>

        <!-- Financial Summary -->
        <div class="financial-summary">
          <h2>Financial Summary</h2>
          <div class="financial-grid">
            <div class="financial-item">
              <div class="label">Total Vista CAREs Subsidy</div>
              <div class="value green">${formatCurrency(totalVistaCares)}</div>
            </div>
            <div class="financial-item">
              <div class="label">Total Client Pays</div>
              <div class="value red">${formatCurrency(totalClientPays)}</div>
            </div>
            <div class="financial-item">
              <div class="label">Total Assistance Requested</div>
              <div class="value blue">${formatCurrency(calculateTotalAssistance(app))}</div>
            </div>
          </div>
          <div style="margin-top: 10px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; text-align: center;">
            <div class="financial-item">
              <div class="label">Program Duration</div>
              <div class="value">${app.totalMonths || 'N/A'} months</div>
            </div>
            <div class="financial-item">
              <div class="label">First Month Total (Including Deposit) Included</div>
              <div class="value">${app.includeSecurityDeposit || 'N/A'}</div>
            </div>
            <div class="financial-item">
              <div class="label">First Month Total (Including Deposit)</div>
              <div class="value">${app.includeSecurityDeposit === 'Yes' ? formatCurrency(app.securityDeposit) : 'N/A'}</div>
            </div>
          </div>
        </div>

        <!-- Application Information -->
        <div class="section">
          <h2>Application Information</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Application ID:</strong> <span>${app.applicationId}</span></div>
              <div class="grid-item"><strong>Status:</strong> <span>${app.status}</span></div>
              <div class="grid-item"><strong>Application Date:</strong> <span>${formatDate(app.applicationDate)}</span></div>
              <div class="grid-item"><strong>Submitted:</strong> <span>${formatDate(app.submittedDate)}</span></div>
              ${app.viewedDate ? `<div class="grid-item"><strong>Viewed:</strong> <span>${formatDate(app.viewedDate)}</span></div>` : ''}
              ${app.approvalDate ? `<div class="grid-item"><strong>Approved:</strong> <span>${formatDate(app.approvalDate)}</span></div>` : ''}
              ${app.denialDate ? `<div class="grid-item"><strong>Denied:</strong> <span>${formatDate(app.denialDate)}</span></div>` : ''}
              ${app.reviewedBy ? `<div class="grid-item"><strong>Reviewed By:</strong> <span>${app.reviewedBy}</span></div>` : ''}
            </div>
          </div>
        </div>

        <!-- Applicant Information -->
        <div class="section">
          <h2>Applicant Information</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Name:</strong> <span>${app.applicantName || 'N/A'}</span></div>
              <div class="grid-item"><strong>Date of Birth:</strong> <span>${formatDate(app.applicantDob)}</span></div>
              <div class="grid-item"><strong>SSN (Last 4):</strong> <span>${app.applicantSsn || 'N/A'}</span></div>
              <div class="grid-item"><strong>Phone:</strong> <span>${app.applicantPhone || 'N/A'}</span></div>
              <div class="grid-item"><strong>Email:</strong> <span>${app.applicantEmail || 'N/A'}</span></div>
              <div class="grid-item"><strong>Address:</strong> <span>${app.applicantAddress || 'N/A'}</span></div>
              <div class="grid-item"><strong>Household Size:</strong> <span>${app.householdSize || 'N/A'}</span></div>
              <div class="grid-item"><strong>Number of Children:</strong> <span>${app.numberOfChildren || 'N/A'}</span></div>
              <div class="grid-item"><strong>Emergency Contact:</strong> <span>${app.emergencyContactName || 'N/A'}</span></div>
              <div class="grid-item"><strong>Emergency Phone:</strong> <span>${app.emergencyContactPhone || 'N/A'}</span></div>
            </div>
          </div>
        </div>

        <!-- Summary of Needs -->
        ${app.summaryOfNeeds ? `
        <div class="section">
          <h2>Summary of Needs</h2>
          <div class="section-content">
            <div class="narrative">${app.summaryOfNeeds}</div>
          </div>
        </div>
        ` : ''}

        <!-- Referring Agency Information -->
        <div class="section">
          <h2>Referring Agency Information</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Agency Name:</strong> <span>${app.agencyName || 'N/A'}</span></div>
              <div class="grid-item"><strong>Address:</strong> <span>${app.agencyAddress || 'N/A'}</span></div>
              <div class="grid-item"><strong>City:</strong> <span>${app.agencyCity || 'N/A'}</span></div>
              <div class="grid-item"><strong>State:</strong> <span>${app.agencyState || 'N/A'}</span></div>
              <div class="grid-item"><strong>ZIP:</strong> <span>${app.agencyZip || 'N/A'}</span></div>
              <div class="grid-item"><strong>Phone:</strong> <span>${app.agencyPhone || 'N/A'}</span></div>
              <div class="grid-item"><strong>Email:</strong> <span>${app.agencyEmail || 'N/A'}</span></div>
              <div class="grid-item"><strong>Website:</strong> <span>${app.agencyWebsite || 'N/A'}</span></div>
              <div class="grid-item"><strong>Tax ID:</strong> <span>${app.agencyTaxId || 'N/A'}</span></div>
            </div>
          </div>
        </div>

        <!-- Case Manager Information -->
        <div class="section">
          <h2>Case Manager Information</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Case Manager:</strong> <span>${app.caseManagerName || 'N/A'}</span></div>
              <div class="grid-item"><strong>Title:</strong> <span>${app.caseManagerTitle || 'N/A'}</span></div>
              <div class="grid-item"><strong>Phone:</strong> <span>${app.caseManagerPhone || 'N/A'}</span></div>
              <div class="grid-item"><strong>Email:</strong> <span>${app.caseManagerEmail || 'N/A'}</span></div>
              <div class="grid-item"><strong>Availability:</strong> <span>${app.caseManagerAvailability || 'N/A'}</span></div>
            </div>
            ${app.alternateContactName || app.alternateContactPhone || app.alternateContactEmail ? `
            <h4 style="margin-top: 10px; margin-bottom: 6px; color: #374151;">Alternate Contact</h4>
            <div class="grid">
              <div class="grid-item"><strong>Name:</strong> <span>${app.alternateContactName || 'N/A'}</span></div>
              <div class="grid-item"><strong>Phone:</strong> <span>${app.alternateContactPhone || 'N/A'}</span></div>
              <div class="grid-item"><strong>Email:</strong> <span>${app.alternateContactEmail || 'N/A'}</span></div>
            </div>
            ` : ''}
          </div>
        </div>

        <!-- Referral Details -->
        <div class="section">
          <h2>Referral Details</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Referral Date:</strong> <span>${formatDate(app.referralDate)}</span></div>
              <div class="grid-item"><strong>Referring Program:</strong> <span>${app.referringProgram || 'N/A'}</span></div>
              <div class="grid-item"><strong>Client ID Number:</strong> <span>${app.clientIdNumber || 'N/A'}</span></div>
              <div class="grid-item"><strong>Length of Service:</strong> <span>${app.lengthOfService || 'N/A'}</span></div>
              <div class="grid-item"><strong>Program Status:</strong> <span>${app.programEnrollmentStatus || 'N/A'}</span></div>
            </div>
            ${app.additionalServices ? `
            <h4 style="margin-top: 10px; margin-bottom: 6px; color: #374151;">Additional Services</h4>
            <div class="narrative">${app.additionalServices}</div>
            ` : ''}
            ${app.agencyCoordination ? `
            <h4 style="margin-top: 10px; margin-bottom: 6px; color: #374151;">Agency Coordination Plan</h4>
            <div class="narrative">${app.agencyCoordination}</div>
            ` : ''}
          </div>
        </div>

        <!-- Income & Employment -->
        <div class="section">
          <h2>Income & Employment</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Current Income:</strong> <span>${formatCurrency(app.currentIncome)}/month</span></div>
              <div class="grid-item"><strong>Projected Income:</strong> <span>${formatCurrency(app.projectedIncome)}/month</span></div>
              <div class="grid-item"><strong>Primary Income Source:</strong> <span>${app.primaryIncomeSource || 'N/A'}</span></div>
              <div class="grid-item"><strong>Employment Status:</strong> <span>${app.employmentStatus || 'N/A'}</span></div>
              ${app.employmentStartDate ? `<div class="grid-item"><strong>Employment Start:</strong> <span>${formatDate(app.employmentStartDate)}</span></div>` : ''}
              ${app.expectedIncomeIncrease ? `<div class="grid-item"><strong>Expected Income Increase:</strong> <span>${formatCurrency(app.expectedIncomeIncrease)}</span></div>` : ''}
            </div>
          </div>
        </div>

        <!-- Lease Information -->
        <div class="section">
          <h2>Lease Information</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Monthly Rent:</strong> <span>${formatCurrency(app.monthlyRent)}</span></div>
              <div class="grid-item"><strong>First Month Total (Including Deposit):</strong> <span>${formatCurrency(app.securityDeposit)}</span></div>
              <div class="grid-item"><strong>Lease Start Date:</strong> <span>${formatLeaseDate(app.leaseStartDate)}</span></div>
              <div class="grid-item"><strong>Lease End Date:</strong> <span>${formatLeaseDate(app.leaseEndDate)}</span></div>
              <div class="grid-item"><strong>Lease Term:</strong> <span>${app.leaseTermMonths || app.totalMonths || 'N/A'} months</span></div>
              <div class="grid-item"><strong>Rent Due Day:</strong> <span>${app.rentDueDay || 'N/A'}</span></div>
            </div>
          </div>
        </div>

        <!-- Landlord Information -->
        <div class="section">
          <h2>Landlord Information</h2>
          <div class="section-content">
            <div class="grid">
              <div class="grid-item"><strong>Landlord Name:</strong> <span>${app.landlordName || 'N/A'}</span></div>
              <div class="grid-item"><strong>Company:</strong> <span>${app.landlordCompany || 'N/A'}</span></div>
              <div class="grid-item"><strong>Phone:</strong> <span>${app.landlordPhone || 'N/A'}</span></div>
              <div class="grid-item"><strong>Email:</strong> <span>${app.landlordEmail || 'N/A'}</span></div>
              <div class="grid-item"><strong>Property Address:</strong> <span>${app.propertyAddress || 'N/A'}</span></div>
              <div class="grid-item"><strong>Payment Address:</strong> <span>${app.paymentAddress || 'N/A'}</span></div>
              <div class="grid-item"><strong>W-9 on File:</strong> <span>${app.w9OnFile || 'N/A'}</span></div>
              <div class="grid-item"><strong>Agreement Signed:</strong> <span>${app.landlordAgreementSigned || 'N/A'}</span></div>
            </div>
          </div>
        </div>

        <!-- Step-Down Plan -->
        ${app.phases && app.phases.length > 0 ? `
        <div class="section">
          <h2>Step-Down Plan</h2>
          <div class="section-content">
            <table>
              <thead>
                <tr>
                  <th>Phase</th>
                  <th>Months</th>
                  <th>Vista CAREs Pays</th>
                  <th>Client Pays</th>
                </tr>
              </thead>
              <tbody>
                ${app.phases.map((phase, idx) => `
                  <tr>
                    <td>Phase ${idx + 1}</td>
                    <td>${phase.months} months</td>
                    <td>${phase.percentage}%</td>
                    <td>${100 - phase.percentage}%</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            ${app.stepDownRationale ? `
            <h4 style="margin-top: 10px; margin-bottom: 6px; color: #374151;">Rationale</h4>
            <div class="narrative">${app.stepDownRationale}</div>
            ` : ''}
          </div>
        </div>
        ` : ''}

        <!-- Monthly Payment Breakdown -->
        ${app.monthlyBreakdown && app.monthlyBreakdown.length > 0 ? `
        <div class="section">
          <h2>Monthly Payment Breakdown</h2>
          <div class="section-content">
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Phase</th>
                  <th class="text-right">Vista CAREs %</th>
                  <th class="text-right">Amount Due</th>
                  <th class="text-right">Vista CAREs Assistance</th>
                  <th class="text-right">Client Pays</th>
                </tr>
              </thead>
              <tbody>
                ${app.monthlyBreakdown.map(month => `
                  <tr>
                    <td>${month.month}</td>
                    <td>${month.phase}</td>
                    <td class="text-right">${month.percentage}%</td>
                    <td class="text-right">${formatCurrency(getRowRent(month, app.monthlyRent))}${month.note ? `<br><small>${String(month.note).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</small>` : ''}</td>
                    <td class="text-right">${formatCurrency(month.assistance)}</td>
                    <td class="text-right">${formatCurrency(month.clientPays)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="4"><strong>TOTALS</strong></td>
                  <td class="text-right" style="color: #059669;">${formatCurrency(totalVistaCares)}</td>
                  <td class="text-right" style="color: #dc2626;">${formatCurrency(totalClientPays)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        ` : ''}

        <!-- Barriers & Support Services -->
        ${app.barriersToHousing || app.supportServicesNeeded || app.longTermHousingPlan ? `
        <div class="section">
          <h2>Barriers & Support Services</h2>
          <div class="section-content">
            ${app.barriersToHousing ? `
            <h4 style="margin-bottom: 6px; color: #374151;">Barriers to Housing</h4>
            <div class="narrative" style="margin-bottom: 10px;">${app.barriersToHousing}</div>
            ` : ''}
            ${app.supportServicesNeeded ? `
            <h4 style="margin-bottom: 6px; color: #374151;">Support Services Needed</h4>
            <div class="narrative" style="margin-bottom: 10px;">${app.supportServicesNeeded}</div>
            ` : ''}
            ${app.longTermHousingPlan ? `
            <h4 style="margin-bottom: 6px; color: #374151;">Long-term Housing Plan</h4>
            <div class="narrative">${app.longTermHousingPlan}</div>
            ` : ''}
          </div>
        </div>
        ` : ''}

        <!-- Admin Notes -->
        ${app.notes && app.notes.length > 0 ? `
        <div class="section">
          <h2>Admin Notes</h2>
          <div class="section-content">
            ${app.notes.map(note => `
              <div style="padding: 8px; background: #f9fafb; margin-bottom: 8px; border-radius: 4px; border-left: 3px solid #3b82f6;">
                <div style="font-size: 10px; color: #6b7280; margin-bottom: 4px;">
                  ${new Date(note.date).toLocaleString()} - ${note.author}
                </div>
                <div>${note.text}</div>
              </div>
            `).join('')}
          </div>
        </div>
        ` : ''}

        <div class="print-footer">
          <p>Vista CAREs Application - Printed on ${new Date().toLocaleString()}</p>
          <p>Application ID: ${app.applicationId}</p>
        </div>

        <script>
          window.onload = function() {
            window.print();
          }
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
  };

  if (loading) {
    return <div className="loading">Loading applications...</div>;
  }

  return (
    <div className="dashboard-container">
      <h1>Vista CAREs Application Dashboard</h1>

      {/* Budget Tracker - Clickable */}
      <div
        className="budget-tracker"
        onClick={() => setShowBudgetModal(true)}
        style={{
          background: 'linear-gradient(135deg, #1e3a5f 0%, #2d5a87 100%)',
          borderRadius: '12px',
          padding: '1.5rem 2rem',
          marginBottom: '2rem',
          color: 'white',
          boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
          cursor: 'pointer',
          transition: 'transform 0.2s, box-shadow 0.2s'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'translateY(-2px)';
          e.currentTarget.style.boxShadow = '0 8px 16px rgba(0, 0, 0, 0.2)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'translateY(0)';
          e.currentTarget.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.1)';
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.5rem' }}>Vista CAREs Budget Tracker</h2>
          <span style={{ fontSize: '0.85rem', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            Click to view approved applicants →
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2rem', marginBottom: '1rem' }}>
          <div>
            <div style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '0.25rem' }}>Total Budget</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 'bold' }}>${TOTAL_BUDGET.toLocaleString()}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '0.25rem' }}>Amount Committed</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#fbbf24' }}>${budgetSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '0.25rem' }}>Remaining Balance</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: budgetRemaining > 0 ? '#4ade80' : '#f87171' }}>
              ${budgetRemaining.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        </div>
        {/* Progress Bar */}
        <div style={{ marginTop: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
            <span>Budget Utilization</span>
            <span>{budgetPercentUsed.toFixed(1)}% used</span>
          </div>
          <div style={{ backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: '999px', height: '12px', overflow: 'hidden' }}>
            <div style={{
              width: `${Math.min(budgetPercentUsed, 100)}%`,
              height: '100%',
              backgroundColor: budgetPercentUsed > 90 ? '#f87171' : budgetPercentUsed > 75 ? '#fbbf24' : '#4ade80',
              borderRadius: '999px',
              transition: 'width 0.5s ease'
            }} />
          </div>
        </div>
      </div>

      {/* Statistics Cards */}
      {statistics && (
        <div className="statistics-grid">
          <div
            className={`stat-card clickable ${filters.status === 'all' ? 'active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: 'all' }))}
          >
            <h3>Total Applications</h3>
            <div className="stat-number">{statistics.total}</div>
          </div>
          <div
            className={`stat-card pending clickable ${filters.status === 'pending' ? 'active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: 'pending' }))}
          >
            <h3>Pending</h3>
            <div className="stat-number">{statistics.pending}</div>
          </div>
          <div
            className={`stat-card viewed clickable ${filters.status === 'viewed' ? 'active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: 'viewed' }))}
          >
            <h3>Viewed</h3>
            <div className="stat-number">{statistics.viewed}</div>
          </div>
          <div
            className={`stat-card approved clickable ${filters.status === 'approved' ? 'active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: 'approved' }))}
          >
            <h3>Approved</h3>
            <div className="stat-number">{statistics.approved}</div>
          </div>
          <div
            className={`stat-card denied clickable ${filters.status === 'denied' ? 'active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: 'denied' }))}
          >
            <h3>Denied</h3>
            <div className="stat-number">{statistics.denied}</div>
          </div>
          <div className="stat-card">
            <h3>Total Requested</h3>
            <div className="stat-number">${statistics.totalRequested.toLocaleString()}</div>
          </div>
          <div
            className={`stat-card approved clickable ${filters.status === 'approved' ? 'active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: 'approved' }))}
          >
            <h3>Total Approved</h3>
            <div className="stat-number">${totalApproved.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div
            className="stat-card clickable"
            style={{ backgroundColor: '#10b981', color: 'white' }}
            onClick={() => setFilters(prev => ({ ...prev, status: 'approved' }))}
          >
            <h3>Subsidized Dollars Spent</h3>
            <div className="stat-number">${calculateTotalSubsidizedDollars().toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div style={{ fontSize: '0.85rem', marginTop: '0.5rem', opacity: 0.9 }}>
              Click to view approved applications
            </div>
          </div>
          <div
            className="stat-card clickable"
            style={{ backgroundColor: '#f59e0b', color: 'white' }}
            onClick={() => setShowFurnitureModal(true)}
          >
            <h3>Furniture Money</h3>
            <div className="stat-number">${furnitureSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div style={{ fontSize: '0.85rem', marginTop: '0.5rem', opacity: 0.9 }}>
              Click to view by client
            </div>
          </div>
          <div
            className="stat-card clickable"
            style={{ backgroundColor: '#8b5cf6', color: 'white' }}
            onClick={openReferralsModal}
          >
            <h3>Referrals</h3>
            <div className="stat-number">{statistics.total}</div>
            <div style={{ fontSize: '0.85rem', marginTop: '0.5rem', opacity: 0.9 }}>
              Click to view by agency
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="filters-section">
        <h2>Filters & Search</h2>
        <div className="filters-grid">
          <div className="filter-group">
            <label>Status</label>
            <select name="status" value={filters.status} onChange={handleFilterChange}>
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="viewed">Viewed</option>
              <option value="approved">Approved</option>
              <option value="denied">Denied</option>
            </select>
          </div>

          <div className="filter-group">
            <label>Search</label>
            <input
              type="text"
              name="searchTerm"
              value={filters.searchTerm}
              onChange={handleFilterChange}
              placeholder="Name, ID, Agency..."
            />
          </div>

          <div className="filter-group">
            <label>Agency</label>
            <input
              type="text"
              name="agency"
              value={filters.agency}
              onChange={handleFilterChange}
              placeholder="Agency name..."
            />
          </div>

          <div className="filter-group">
            <label>Household Size</label>
            <input
              type="number"
              name="householdSize"
              value={filters.householdSize}
              onChange={handleFilterChange}
              min="0"
            />
          </div>

          <div className="filter-group">
            <label>Min Income</label>
            <input
              type="number"
              name="minIncome"
              value={filters.minIncome}
              onChange={handleFilterChange}
              placeholder="$0"
            />
          </div>

          <div className="filter-group">
            <label>Max Income</label>
            <input
              type="number"
              name="maxIncome"
              value={filters.maxIncome}
              onChange={handleFilterChange}
              placeholder="$10,000"
            />
          </div>

          <div className="filter-group">
            <label>Min Assistance</label>
            <input
              type="number"
              name="minAmount"
              value={filters.minAmount}
              onChange={handleFilterChange}
              placeholder="$0"
            />
          </div>

          <div className="filter-group">
            <label>Max Assistance</label>
            <input
              type="number"
              name="maxAmount"
              value={filters.maxAmount}
              onChange={handleFilterChange}
              placeholder="$50,000"
            />
          </div>

          <div className="filter-group">
            <label>Date From</label>
            <input
              type="date"
              name="dateFrom"
              value={filters.dateFrom}
              onChange={handleFilterChange}
            />
          </div>

          <div className="filter-group">
            <label>Date To</label>
            <input
              type="date"
              name="dateTo"
              value={filters.dateTo}
              onChange={handleFilterChange}
            />
          </div>
        </div>

        <button className="btn btn-secondary" onClick={clearFilters}>
          Clear All Filters
        </button>
      </div>

      {/* Report Fields Selection */}
      <div className="report-fields-section">
        <h2>Custom Report Fields</h2>
        <p>Select which fields to include in your exported report:</p>
        <div className="checkbox-grid">
          {Object.keys(reportFields).map(key => (
            <label key={key} className="checkbox-label">
              <input
                type="checkbox"
                checked={reportFields[key]}
                onChange={(e) => setReportFields(prev => ({
                  ...prev,
                  [key]: e.target.checked
                }))}
              />
              {key.replace(/([A-Z])/g, ' $1').trim()}
            </label>
          ))}
        </div>
        <button className="btn btn-success" onClick={generateReportPreview}>
          Preview Report ({filteredApplications.length} applications)
        </button>
      </div>

      {/* Applications Table */}
      <div className="applications-section">
        <h2>Applications ({filteredApplications.length})</h2>
        <div className="table-container">
          <table className="applications-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Date</th>
                <th>Applicant</th>
                <th>Agency</th>
                <th>Case Manager</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredApplications.length > 0 ? (
                filteredApplications.map(app => (
                  <tr key={app.id} className={`status-${app.status}`}>
                    <td>{app.applicationId}</td>
                    <td>{new Date(app.submittedDate).toLocaleDateString()}</td>
                    <td>{app.applicantName}</td>
                    <td>{app.agencyName}</td>
                    <td>{app.caseManagerName}</td>
                    <td>${parseFloat(app.totalAssistanceRequested || 0).toLocaleString()}</td>
                    <td>
                      <span className={`status-badge ${app.status}`}>
                        {app.status}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-small btn-view"
                          onClick={() => viewApplication(app)}
                        >
                          View
                        </button>
                        <button
                          className="btn-small"
                          style={{ backgroundColor: '#3b82f6', color: 'white' }}
                          onClick={() => openEditModal(app)}
                        >
                          Edit
                        </button>
                        {app.status !== 'approved' && (
                          <button
                            className="btn-small btn-approve"
                            onClick={() => updateApplicationStatus(app.id, 'approved')}
                          >
                            Approve
                          </button>
                        )}
                        {app.status === 'approved' && (
                          <button
                            className="btn-small btn-unapprove"
                            onClick={() => updateApplicationStatus(app.id, 'pending')}
                          >
                            Unapprove
                          </button>
                        )}
                        {app.status === 'approved' && (
                          <button
                            className="btn-small"
                            style={{ backgroundColor: '#f59e0b', color: 'white' }}
                            onClick={() => openFurniturePopup(app)}
                          >
                            Furniture
                          </button>
                        )}
                        {app.status !== 'denied' && (
                          <button
                            className="btn-small btn-deny"
                            onClick={() => updateApplicationStatus(app.id, 'denied')}
                          >
                            Deny
                          </button>
                        )}
                        <button
                          className="btn-small"
                          style={{ backgroundColor: '#dc2626', color: 'white' }}
                          onClick={() => confirmDelete(app)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '2rem' }}>
                    No applications found matching your filters
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && applicationToDelete && (
        <div className="modal-overlay" onClick={cancelDelete}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <button className="modal-close" onClick={cancelDelete}>×</button>

            <h2 style={{ color: '#dc2626' }}>⚠️ Delete Application</h2>

            <div className="detail-section" style={{ backgroundColor: '#fef2f2', padding: '1.5rem', borderRadius: '8px', border: '2px solid #dc2626' }}>
              <p style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>
                Are you sure you want to delete this application?
              </p>
              <div className="detail-grid">
                <div><strong>Application ID:</strong> {applicationToDelete.applicationId}</div>
                <div><strong>Applicant:</strong> {applicationToDelete.applicantName}</div>
                <div><strong>Agency:</strong> {applicationToDelete.agencyName}</div>
                <div><strong>Status:</strong> {applicationToDelete.status}</div>
                <div><strong>Amount:</strong> ${parseFloat(applicationToDelete.totalAssistanceRequested || 0).toLocaleString()}</div>
              </div>
              <p style={{ marginTop: '1rem', color: '#dc2626', fontWeight: 'bold' }}>
                ⚠️ This action cannot be undone!
              </p>
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-danger"
                onClick={deleteApplication}
              >
                Yes, Delete Application
              </button>
              <button className="btn btn-secondary" onClick={cancelDelete}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Application Modal */}
      {showEditModal && editingApplication && (
        <div className="modal-overlay" onClick={closeEditModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '800px', maxHeight: '90vh' }}>
            <button className="modal-close" onClick={closeEditModal}>×</button>

            <h2>Edit Application - {editingApplication.applicationId}</h2>

            <div style={{ maxHeight: '65vh', overflowY: 'auto', padding: '1rem' }}>
              {/* Applicant Information */}
              <div className="detail-section">
                <h3>Applicant Information</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Name:</strong></label>
                    <input
                      type="text"
                      value={editFormData.applicantName || ''}
                      onChange={(e) => handleEditChange('applicantName', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Phone:</strong></label>
                    <input
                      type="text"
                      value={editFormData.applicantPhone || ''}
                      onChange={(e) => handleEditChange('applicantPhone', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Email:</strong></label>
                    <input
                      type="email"
                      value={editFormData.applicantEmail || ''}
                      onChange={(e) => handleEditChange('applicantEmail', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Household Size:</strong></label>
                    <input
                      type="number"
                      value={editFormData.householdSize || ''}
                      onChange={(e) => handleEditChange('householdSize', parseInt(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Agency Information */}
              <div className="detail-section">
                <h3>Agency Information</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Agency Name:</strong></label>
                    <input
                      type="text"
                      value={editFormData.agencyName || ''}
                      onChange={(e) => handleEditChange('agencyName', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Case Manager:</strong></label>
                    <input
                      type="text"
                      value={editFormData.caseManagerName || ''}
                      onChange={(e) => handleEditChange('caseManagerName', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Manager Email:</strong></label>
                    <input
                      type="email"
                      value={editFormData.caseManagerEmail || ''}
                      onChange={(e) => handleEditChange('caseManagerEmail', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Manager Phone:</strong></label>
                    <input
                      type="text"
                      value={editFormData.caseManagerPhone || ''}
                      onChange={(e) => handleEditChange('caseManagerPhone', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Financial Information */}
              <div className="detail-section">
                <h3>Financial Information</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Monthly Rent:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.monthlyRent || ''}
                      onChange={(e) => handleEditChange('monthlyRent', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>First Month Total (Including Deposit):</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.securityDeposit || ''}
                      onChange={(e) => handleEditChange('securityDeposit', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Furniture Amount:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.furnitureAmount || ''}
                      onChange={(e) => handleEditChange('furnitureAmount', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Current Income:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.currentIncome || ''}
                      onChange={(e) => handleEditChange('currentIncome', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Projected Income:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.projectedIncome || ''}
                      onChange={(e) => handleEditChange('projectedIncome', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Landlord Information */}
              <div className="detail-section">
                <h3>Landlord Information</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Landlord Name:</strong></label>
                    <input
                      type="text"
                      value={editFormData.landlordName || ''}
                      onChange={(e) => handleEditChange('landlordName', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Landlord Phone:</strong></label>
                    <input
                      type="text"
                      value={editFormData.landlordPhone || ''}
                      onChange={(e) => handleEditChange('landlordPhone', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Landlord Email:</strong></label>
                    <input
                      type="email"
                      value={editFormData.landlordEmail || ''}
                      onChange={(e) => handleEditChange('landlordEmail', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Property Address:</strong></label>
                    <input
                      type="text"
                      value={editFormData.propertyAddress || ''}
                      onChange={(e) => handleEditChange('propertyAddress', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Status */}
              <div className="detail-section">
                <h3>Application Status</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Status:</strong></label>
                    <select
                      value={editFormData.status || ''}
                      onChange={(e) => handleEditChange('status', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    >
                      <option value="pending">Pending</option>
                      <option value="viewed">Viewed</option>
                      <option value="approved">Approved</option>
                      <option value="denied">Denied</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Lease Information */}
              <div className="detail-section">
                <h3>Lease Information</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Lease Start Date:</strong></label>
                    <input
                      type="date"
                      value={editFormData.leaseStartDate?.split('T')[0] || ''}
                      onChange={(e) => handleEditChange('leaseStartDate', e.target.value || null)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Lease End Date:</strong></label>
                    <input
                      type="date"
                      value={editFormData.leaseEndDate?.split('T')[0] || ''}
                      onChange={(e) => handleEditChange('leaseEndDate', e.target.value || null)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Total Months:</strong></label>
                    <input
                      type="number"
                      value={editFormData.totalMonths || ''}
                      onChange={(e) => handleEditChange('totalMonths', parseInt(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Monthly Breakdown - EDITABLE */}
              {editFormData.monthlyBreakdown && editFormData.monthlyBreakdown.length > 0 && (
                <div className="detail-section">
                  <h3>Monthly Payment Breakdown (Editable)</h3>
                  <p style={{ fontSize: '0.9rem', color: '#666', marginBottom: '1rem' }}>
                    Edit any month's Amount Due, Vista CAREs Assistance, or Client Pays. Month 1 often differs
                    (deposit, move-in fees, etc.): raise its Amount Due and the split recalculates; then adjust as needed.
                    Changing Monthly Rent or the Step-Down Phases rebuilds this schedule and clears these edits.
                  </p>
                  <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                    <table className="detail-table">
                      <thead style={{ position: 'sticky', top: 0, backgroundColor: '#fff' }}>
                        <tr>
                          <th>Month</th>
                          <th>Phase</th>
                          <th>Vista CAREs %</th>
                          <th>Amount Due ($)</th>
                          <th>Vista CAREs Assistance ($)</th>
                          <th>Client Pays ($)</th>
                          <th>Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editFormData.monthlyBreakdown.map((month, idx) => {
                          const rowRent = getRowRent(month, editFormData.monthlyRent);
                          const updateRow = (changes) => {
                            const newBreakdown = [...editFormData.monthlyBreakdown];
                            newBreakdown[idx] = { ...newBreakdown[idx], ...changes };
                            handleEditChange('monthlyBreakdown', newBreakdown);
                          };
                          return (
                          <tr key={idx} style={rowRent !== (parseFloat(editFormData.monthlyRent) || 0) ? { backgroundColor: '#fffbeb' } : undefined}>
                            <td>{month.month}</td>
                            <td>{month.phase}</td>
                            <td>{month.percentage}%</td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                value={rowRent}
                                onChange={(e) => {
                                  const rent = parseFloat(e.target.value) || 0;
                                  // New amount due: re-split it by this month's phase percentage
                                  const assistance = rent * ((parseFloat(month.percentage) || 0) / 100);
                                  updateRow({ rent, assistance, clientPays: rent - assistance });
                                }}
                                style={{ width: '100px', padding: '0.25rem' }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                value={month.assistance || 0}
                                onChange={(e) => {
                                  const assistance = parseFloat(e.target.value) || 0;
                                  updateRow({ rent: rowRent, assistance, clientPays: rowRent - assistance });
                                }}
                                style={{ width: '100px', padding: '0.25rem' }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                value={month.clientPays || 0}
                                onChange={(e) => {
                                  const clientPays = parseFloat(e.target.value) || 0;
                                  updateRow({ rent: rowRent, clientPays, assistance: rowRent - clientPays });
                                }}
                                style={{ width: '100px', padding: '0.25rem' }}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                value={month.note || ''}
                                placeholder={idx === 0 ? 'e.g. incl. deposit' : ''}
                                onChange={(e) => updateRow({ note: e.target.value })}
                                style={{ width: '140px', padding: '0.25rem' }}
                              />
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ fontWeight: 'bold', backgroundColor: '#f3f4f6' }}>
                          <td colSpan="4">TOTALS</td>
                          <td style={{ color: '#059669' }}>
                            ${editFormData.monthlyBreakdown.reduce((sum, m) => sum + (m.assistance || 0), 0).toFixed(2)}
                          </td>
                          <td style={{ color: '#dc2626' }}>
                            ${editFormData.monthlyBreakdown.reduce((sum, m) => sum + (m.clientPays || 0), 0).toFixed(2)}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* Step-Down Phases */}
              {editFormData.phases && editFormData.phases.length > 0 && (
                <div className="detail-section">
                  <h3>Step-Down Phases (Editable)</h3>
                  <table className="detail-table">
                    <thead>
                      <tr>
                        <th>Phase</th>
                        <th>Vista CAREs Pays (%)</th>
                        <th>Months</th>
                      </tr>
                    </thead>
                    <tbody>
                      {editFormData.phases.map((phase, idx) => (
                        <tr key={idx}>
                          <td>Phase {idx + 1}</td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={phase.percentage || 0}
                              onChange={(e) => {
                                const newPhases = [...editFormData.phases];
                                newPhases[idx].percentage = parseInt(e.target.value) || 0;
                                handleEditChange('phases', newPhases);
                              }}
                              style={{ width: '80px', padding: '0.25rem' }}
                            />
                            %
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              value={phase.months || 0}
                              onChange={(e) => {
                                const newPhases = [...editFormData.phases];
                                newPhases[idx].months = parseInt(e.target.value) || 0;
                                handleEditChange('phases', newPhases);
                              }}
                              style={{ width: '80px', padding: '0.25rem' }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Calculated Totals */}
              <div className="detail-section">
                <h3>Calculated Totals</h3>
                <div className="detail-grid">
                  <div>
                    <label><strong>Total Rental Assistance:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.totalRentalAssistance || ''}
                      onChange={(e) => handleEditChange('totalRentalAssistance', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>First Month Total (Including Deposit):</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.securityAmount || ''}
                      onChange={(e) => handleEditChange('securityAmount', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Pro-Rated Amount:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.proratedAmount || ''}
                      onChange={(e) => handleEditChange('proratedAmount', e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                  <div>
                    <label><strong>Total Assistance Requested:</strong></label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFormData.totalAssistanceRequested || ''}
                      onChange={(e) => handleEditChange('totalAssistanceRequested', parseFloat(e.target.value))}
                      style={{ width: '100%', padding: '0.5rem', marginTop: '0.25rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Summary of Needs */}
              <div className="detail-section">
                <h3>Summary of Needs</h3>
                <textarea
                  value={editFormData.summaryOfNeeds || ''}
                  onChange={(e) => handleEditChange('summaryOfNeeds', e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', minHeight: '100px' }}
                />
              </div>

              {/* Step-Down Rationale */}
              <div className="detail-section">
                <h3>Step-Down Plan Rationale</h3>
                <textarea
                  value={editFormData.stepDownRationale || ''}
                  onChange={(e) => handleEditChange('stepDownRationale', e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', minHeight: '100px' }}
                />
              </div>
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-success"
                onClick={saveEditedApplication}
              >
                Save Changes
              </button>
              <button className="btn btn-secondary" onClick={closeEditModal}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Preview Modal */}
      {showReportPreview && previewData && (
        <div className="modal-overlay" onClick={() => setShowReportPreview(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '90%', maxHeight: '90vh' }}>
            <button className="modal-close" onClick={() => setShowReportPreview(false)}>×</button>

            <h2>Custom Report Preview</h2>

            <div className="detail-section" style={{ backgroundColor: '#ecfdf5', padding: '1.5rem', borderRadius: '8px', border: '2px solid #10b981', marginBottom: '1.5rem' }}>
              <h3 style={{ color: '#047857', marginBottom: '1rem' }}>Report Summary</h3>
              <div className="detail-grid">
                <div>
                  <strong>Total Applications in Report:</strong> {previewData.rows.length}
                </div>
                <div>
                  <strong>Report Generated:</strong> {new Date().toLocaleString()}
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <strong style={{ fontSize: '1.2rem' }}>Total Subsidized Dollars Spent:</strong>
                  <span style={{ color: '#047857', fontWeight: 'bold', fontSize: '1.3rem', marginLeft: '1rem' }}>
                    ${previewData.totalSubsidized.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <div style={{ fontSize: '0.9rem', color: '#065f46', marginTop: '0.5rem' }}>
                    (Only includes approved applications - excludes client contributions)
                  </div>
                </div>
              </div>
            </div>

            <div style={{ maxHeight: '50vh', overflowY: 'auto', marginBottom: '1.5rem' }}>
              <table className="applications-table">
                <thead style={{ position: 'sticky', top: 0, backgroundColor: '#fff', zIndex: 10 }}>
                  <tr>
                    {previewData.headers.map(header => (
                      <th key={header.key}>{header.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewData.rows.map((row, idx) => (
                    <tr key={idx}>
                      {previewData.headers.map(header => (
                        <td key={header.key}>{row[header.key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-success"
                onClick={() => {
                  exportToCSV();
                  setShowReportPreview(false);
                }}
              >
                Download CSV
              </button>
              <button className="btn btn-secondary" onClick={() => setShowReportPreview(false)}>
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Application Detail Modal */}
      {selectedApplication && (
        <div className="modal-overlay" onClick={closeDetail}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={closeDetail}>×</button>

            <h2>Application Details - {selectedApplication.applicationId}</h2>

            <div className="detail-section">
              <h3>Application Information</h3>
              <div className="detail-grid">
                <div><strong>Application ID:</strong> {selectedApplication.applicationId}</div>
                <div><strong>Status:</strong> <span className={`status-badge ${selectedApplication.status}`}>{selectedApplication.status}</span></div>
                <div><strong>Application Date:</strong> {selectedApplication.applicationDate ? new Date(selectedApplication.applicationDate).toLocaleDateString() : 'N/A'}</div>
                <div><strong>Submitted:</strong> {new Date(selectedApplication.submittedDate).toLocaleString()}</div>
                {selectedApplication.viewedDate && (
                  <div><strong>Viewed:</strong> {new Date(selectedApplication.viewedDate).toLocaleString()}</div>
                )}
                {selectedApplication.approvalDate && (
                  <div><strong>Approved:</strong> {new Date(selectedApplication.approvalDate).toLocaleString()}</div>
                )}
                {selectedApplication.denialDate && (
                  <div><strong>Denied:</strong> {new Date(selectedApplication.denialDate).toLocaleString()}</div>
                )}
                {selectedApplication.reviewedBy && (
                  <div><strong>Reviewed By:</strong> {selectedApplication.reviewedBy}</div>
                )}
              </div>
            </div>

            {/* Financial Summary - MAIN REQUEST */}
            <div className="detail-section" style={{ backgroundColor: '#f0f9ff', padding: '1.5rem', borderRadius: '8px', border: '2px solid #3b82f6' }}>
              <h3 style={{ color: '#1e40af', marginBottom: '1rem' }}>Financial Summary</h3>
              <div className="detail-grid">
                <div style={{ fontSize: '1.1rem' }}>
                  <strong>Total Vista CAREs Subsidy:</strong>
                  <span style={{ color: '#059669', fontWeight: 'bold', marginLeft: '0.5rem' }}>
                    ${(() => {
                      if (selectedApplication.monthlyBreakdown && selectedApplication.monthlyBreakdown.length > 0) {
                        const total = selectedApplication.monthlyBreakdown.reduce((sum, month) => sum + (month.assistance || 0), 0);
                        return total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                      }
                      return parseFloat(selectedApplication.totalRentalAssistance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    })()}
                  </span>
                </div>
                <div style={{ fontSize: '1.1rem' }}>
                  <strong>Total Client Pays:</strong>
                  <span style={{ color: '#dc2626', fontWeight: 'bold', marginLeft: '0.5rem' }}>
                    ${(() => {
                      if (selectedApplication.monthlyBreakdown && selectedApplication.monthlyBreakdown.length > 0) {
                        const total = selectedApplication.monthlyBreakdown.reduce((sum, month) => sum + (month.clientPays || 0), 0);
                        return total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                      }
                      return '0.00';
                    })()}
                  </span>
                </div>
                <div><strong>Program Duration:</strong> {selectedApplication.totalMonths || 'N/A'} months</div>
                <div><strong>First Month Total (Including Deposit) Included:</strong> {selectedApplication.includeSecurityDeposit || 'N/A'}</div>
                {selectedApplication.includeSecurityDeposit === 'Yes' && selectedApplication.securityDeposit && (
                  <div><strong>First Month Total (Including Deposit):</strong> ${parseFloat(selectedApplication.securityDeposit).toFixed(2)}</div>
                )}
                {parseFloat(selectedApplication.furnitureAmount) > 0 && (
                  <div><strong>Furniture Amount:</strong> ${parseFloat(selectedApplication.furnitureAmount).toFixed(2)}</div>
                )}
                {parseFloat(selectedApplication.proratedAmount) > 0 && (
                  <div><strong>Pro-Rated Amount:</strong> ${parseFloat(selectedApplication.proratedAmount).toFixed(2)}</div>
                )}
                <div style={{ fontSize: '1.1rem' }}>
                  <strong>Total Assistance Requested:</strong>
                  <span style={{ color: '#1e40af', fontWeight: 'bold', marginLeft: '0.5rem' }}>
                    ${calculateTotalAssistance(selectedApplication).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            <div className="detail-section">
              <h3>Applicant Information</h3>
              <div className="detail-grid">
                <div><strong>Name:</strong> {selectedApplication.applicantName}</div>
                <div><strong>Date of Birth:</strong> {selectedApplication.applicantDob ? new Date(selectedApplication.applicantDob).toLocaleDateString() : 'N/A'}</div>
                <div><strong>SSN:</strong> {selectedApplication.applicantSsn || 'N/A'}</div>
                <div><strong>Phone:</strong> {selectedApplication.applicantPhone}</div>
                <div><strong>Email:</strong> {selectedApplication.applicantEmail}</div>
                <div><strong>Address:</strong> {selectedApplication.applicantAddress}</div>
                <div><strong>Household Size:</strong> {selectedApplication.householdSize}</div>
                <div><strong>Number of Children:</strong> {selectedApplication.numberOfChildren}</div>
                <div><strong>Emergency Contact:</strong> {selectedApplication.emergencyContactName || 'N/A'}</div>
                <div><strong>Emergency Phone:</strong> {selectedApplication.emergencyContactPhone || 'N/A'}</div>
              </div>
            </div>

            <div className="detail-section">
              <h3>Summary of Needs</h3>
              <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.summaryOfNeeds || 'N/A'}</p>
            </div>

            <div className="detail-section">
              <h3>Referring Agency Information</h3>
              <div className="detail-grid">
                <div><strong>Agency Name:</strong> {selectedApplication.agencyName}</div>
                <div><strong>Address:</strong> {selectedApplication.agencyAddress || 'N/A'}</div>
                <div><strong>City:</strong> {selectedApplication.agencyCity || 'N/A'}</div>
                <div><strong>State:</strong> {selectedApplication.agencyState || 'N/A'}</div>
                <div><strong>ZIP:</strong> {selectedApplication.agencyZip || 'N/A'}</div>
                <div><strong>Phone:</strong> {selectedApplication.agencyPhone || 'N/A'}</div>
                <div><strong>Email:</strong> {selectedApplication.agencyEmail || 'N/A'}</div>
                <div><strong>Website:</strong> {selectedApplication.agencyWebsite || 'N/A'}</div>
                <div><strong>Tax ID:</strong> {selectedApplication.agencyTaxId || 'N/A'}</div>
              </div>
            </div>

            <div className="detail-section">
              <h3>Case Manager Information</h3>
              <div className="detail-grid">
                <div><strong>Case Manager:</strong> {selectedApplication.caseManagerName}</div>
                <div><strong>Title:</strong> {selectedApplication.caseManagerTitle || 'N/A'}</div>
                <div><strong>Phone:</strong> {selectedApplication.caseManagerPhone}</div>
                <div><strong>Email:</strong> {selectedApplication.caseManagerEmail}</div>
                <div><strong>Availability:</strong> {selectedApplication.caseManagerAvailability || 'N/A'}</div>
              </div>
              {(selectedApplication.alternateContactName || selectedApplication.alternateContactPhone || selectedApplication.alternateContactEmail) && (
                <>
                  <h4 style={{ marginTop: '1rem' }}>Alternate Contact</h4>
                  <div className="detail-grid">
                    <div><strong>Name:</strong> {selectedApplication.alternateContactName || 'N/A'}</div>
                    <div><strong>Phone:</strong> {selectedApplication.alternateContactPhone || 'N/A'}</div>
                    <div><strong>Email:</strong> {selectedApplication.alternateContactEmail || 'N/A'}</div>
                  </div>
                </>
              )}
            </div>

            <div className="detail-section">
              <h3>Referral Details</h3>
              <div className="detail-grid">
                <div><strong>Referral Date:</strong> {selectedApplication.referralDate ? new Date(selectedApplication.referralDate).toLocaleDateString() : 'N/A'}</div>
                <div><strong>Referring Program:</strong> {selectedApplication.referringProgram || 'N/A'}</div>
                <div><strong>Client ID Number:</strong> {selectedApplication.clientIdNumber || 'N/A'}</div>
                <div><strong>Length of Service:</strong> {selectedApplication.lengthOfService || 'N/A'}</div>
                <div><strong>Program Status:</strong> {selectedApplication.programEnrollmentStatus || 'N/A'}</div>
              </div>
              {selectedApplication.additionalServices && (
                <>
                  <h4 style={{ marginTop: '1rem' }}>Additional Services</h4>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.additionalServices}</p>
                </>
              )}
              {selectedApplication.agencyCoordination && (
                <>
                  <h4 style={{ marginTop: '1rem' }}>Agency Coordination Plan</h4>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.agencyCoordination}</p>
                </>
              )}
            </div>

            <div className="detail-section">
              <h3>Income & Employment</h3>
              <div className="detail-grid">
                <div><strong>Current Income:</strong> ${parseFloat(selectedApplication.currentIncome || 0).toFixed(2)}/month</div>
                <div><strong>Projected Income:</strong> ${parseFloat(selectedApplication.projectedIncome || 0).toFixed(2)}/month</div>
                <div><strong>Primary Income Source:</strong> {selectedApplication.primaryIncomeSource || 'N/A'}</div>
                <div><strong>Employment Status:</strong> {selectedApplication.employmentStatus || 'N/A'}</div>
                {selectedApplication.employmentStartDate && (
                  <div><strong>Employment Start:</strong> {new Date(selectedApplication.employmentStartDate).toLocaleDateString()}</div>
                )}
                {selectedApplication.expectedIncomeIncrease && (
                  <div><strong>Expected Income Increase:</strong> ${parseFloat(selectedApplication.expectedIncomeIncrease).toFixed(2)}</div>
                )}
              </div>
            </div>

            <div className="detail-section">
              <h3>Lease Information</h3>
              <div className="detail-grid">
                <div><strong>Monthly Rent:</strong> ${parseFloat(selectedApplication.monthlyRent || 0).toFixed(2)}</div>
                <div><strong>First Month Total (Including Deposit):</strong> ${parseFloat(selectedApplication.securityDeposit || 0).toFixed(2)}</div>
                <div><strong>Lease Start Date:</strong> {formatLeaseDate(selectedApplication.leaseStartDate)}</div>
                <div><strong>Lease End Date:</strong> {formatLeaseDate(selectedApplication.leaseEndDate)}</div>
                <div><strong>Lease Term:</strong> {selectedApplication.leaseTermMonths || selectedApplication.totalMonths || 'N/A'} months</div>
                <div><strong>Rent Due Day:</strong> {selectedApplication.rentDueDay || 'N/A'}</div>
              </div>
            </div>

            <div className="detail-section">
              <h3>Step-Down Plan</h3>
              {selectedApplication.phases && selectedApplication.phases.length > 0 ? (
                <table className="detail-table" style={{ marginBottom: '1rem' }}>
                  <thead>
                    <tr>
                      <th>Phase</th>
                      <th>Months</th>
                      <th>Vista CAREs Pays</th>
                      <th>Client Pays</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedApplication.phases.map((phase, idx) => (
                      <tr key={idx}>
                        <td>Phase {idx + 1}</td>
                        <td>{phase.months} months</td>
                        <td>{phase.percentage}%</td>
                        <td>{100 - phase.percentage}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p>No phase information available</p>
              )}
              <h4>Rationale</h4>
              <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.stepDownRationale || 'N/A'}</p>
            </div>

            <div className="detail-section">
              <h3>Barriers & Support Services</h3>
              {selectedApplication.barriersToHousing && (
                <>
                  <h4>Barriers to Housing</h4>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.barriersToHousing}</p>
                </>
              )}
              {selectedApplication.supportServicesNeeded && (
                <>
                  <h4 style={{ marginTop: '1rem' }}>Support Services Needed</h4>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.supportServicesNeeded}</p>
                </>
              )}
              {selectedApplication.longTermHousingPlan && (
                <>
                  <h4 style={{ marginTop: '1rem' }}>Long-term Housing Plan</h4>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{selectedApplication.longTermHousingPlan}</p>
                </>
              )}
            </div>

            <div className="detail-section">
              <h3>Landlord Information</h3>
              <div className="detail-grid">
                <div><strong>Landlord Name:</strong> {selectedApplication.landlordName || 'N/A'}</div>
                <div><strong>Company:</strong> {selectedApplication.landlordCompany || 'N/A'}</div>
                <div><strong>Phone:</strong> {selectedApplication.landlordPhone || 'N/A'}</div>
                <div><strong>Email:</strong> {selectedApplication.landlordEmail || 'N/A'}</div>
                <div><strong>Property Address:</strong> {selectedApplication.propertyAddress || 'N/A'}</div>
                <div><strong>Payment Address:</strong> {selectedApplication.paymentAddress || 'N/A'}</div>
                <div><strong>W-9 on File:</strong> {selectedApplication.w9OnFile || 'N/A'}</div>
                <div><strong>Agreement Signed:</strong> {selectedApplication.landlordAgreementSigned || 'N/A'}</div>
              </div>
            </div>

            {selectedApplication.monthlyBreakdown && selectedApplication.monthlyBreakdown.length > 0 && (
              <div className="detail-section">
                <h3>Monthly Payment Breakdown</h3>
                <table className="detail-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Phase</th>
                      <th>Vista CAREs %</th>
                      <th>Amount Due</th>
                      <th>Vista CAREs Assistance</th>
                      <th>Client Pays</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedApplication.monthlyBreakdown.map((month, idx) => (
                      <tr key={idx}>
                        <td>{month.month}</td>
                        <td>{month.phase}</td>
                        <td>{month.percentage}%</td>
                        <td>
                          ${getRowRent(month, selectedApplication.monthlyRent).toFixed(2)}
                          {month.note && <div style={{ fontSize: '0.8rem', color: '#666' }}>{month.note}</div>}
                        </td>
                        <td>${(parseFloat(month.assistance) || 0).toFixed(2)}</td>
                        <td>${(parseFloat(month.clientPays) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ fontWeight: 'bold', backgroundColor: '#f3f4f6' }}>
                      <td colSpan="4">TOTALS</td>
                      <td style={{ color: '#059669' }}>
                        ${selectedApplication.monthlyBreakdown.reduce((sum, month) => sum + (month.assistance || 0), 0).toFixed(2)}
                      </td>
                      <td style={{ color: '#dc2626' }}>
                        ${selectedApplication.monthlyBreakdown.reduce((sum, month) => sum + (month.clientPays || 0), 0).toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {selectedApplication.notes && selectedApplication.notes.length > 0 && (
              <div className="detail-section">
                <h3>Admin Notes</h3>
                {selectedApplication.notes.map((note, idx) => (
                  <div key={idx} style={{ padding: '0.75rem', backgroundColor: '#f9fafb', marginBottom: '0.5rem', borderRadius: '4px', borderLeft: '3px solid #3b82f6' }}>
                    <div style={{ fontSize: '0.85rem', color: '#6b7280', marginBottom: '0.25rem' }}>
                      {new Date(note.date).toLocaleString()} - {note.author}
                    </div>
                    <div>{note.text}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="modal-actions">
              <button
                className="btn btn-print"
                onClick={() => printApplication(selectedApplication)}
                style={{ backgroundColor: '#6366f1', color: 'white' }}
              >
                🖨️ Print Application
              </button>
              <button
                className="btn btn-success"
                onClick={() => {
                  updateApplicationStatus(selectedApplication.id, 'approved');
                  closeDetail();
                }}
              >
                Approve Application
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  updateApplicationStatus(selectedApplication.id, 'denied');
                  closeDetail();
                }}
              >
                Deny Application
              </button>
              <button className="btn btn-secondary" onClick={closeDetail}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Budget Tracker Modal - Approved Applicants */}
      {showBudgetModal && (
        <div className="modal-overlay" onClick={() => setShowBudgetModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '900px', maxHeight: '90vh' }}>
            <button className="modal-close" onClick={() => setShowBudgetModal(false)}>×</button>

            <h2 style={{ marginBottom: '1.5rem' }}>Vista CAREs Budget - Approved Applicants</h2>

            {/* Budget Summary */}
            <div style={{
              background: 'linear-gradient(135deg, #1e3a5f 0%, #2d5a87 100%)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem',
              color: 'white'
            }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.5rem', textAlign: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.85rem', opacity: 0.8 }}>Total Budget</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>${TOTAL_BUDGET.toLocaleString()}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.85rem', opacity: 0.8 }}>Amount Committed</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#fbbf24' }}>
                    ${budgetSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.85rem', opacity: 0.8 }}>Remaining</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: budgetRemaining > 0 ? '#4ade80' : '#f87171' }}>
                    ${budgetRemaining.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: '1rem' }}>
                <div style={{ backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: '999px', height: '10px', overflow: 'hidden' }}>
                  <div style={{
                    width: `${Math.min(budgetPercentUsed, 100)}%`,
                    height: '100%',
                    backgroundColor: budgetPercentUsed > 90 ? '#f87171' : budgetPercentUsed > 75 ? '#fbbf24' : '#4ade80',
                    borderRadius: '999px'
                  }} />
                </div>
                <div style={{ textAlign: 'center', fontSize: '0.85rem', marginTop: '0.5rem', opacity: 0.8 }}>
                  {budgetPercentUsed.toFixed(1)}% utilized
                </div>
              </div>
            </div>

            {/* Approved Applicants List */}
            <div style={{ maxHeight: '50vh', overflowY: 'auto' }}>
              <h3 style={{ marginBottom: '1rem' }}>
                Approved Applicants ({getApprovedApplicationsWithAmounts().length})
              </h3>

              {getApprovedApplicationsWithAmounts().length > 0 ? (
                <div>
                  <table className="applications-table">
                    <thead style={{ position: 'sticky', top: 0, backgroundColor: '#fff', zIndex: 10 }}>
                      <tr>
                        <th></th>
                        <th>Application ID</th>
                        <th>Applicant Name</th>
                        <th>Agency</th>
                        <th style={{ textAlign: 'right' }}>Committed Amount</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {getApprovedApplicationsWithAmounts().map(app => (
                        <React.Fragment key={app.id}>
                          <tr style={{ backgroundColor: expandedBudgetApp === app.id ? '#f0f9ff' : 'inherit' }}>
                            <td style={{ width: '40px' }}>
                              <button
                                onClick={() => toggleBudgetExpand(app)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  fontSize: '1.2rem',
                                  padding: '0.25rem',
                                  transition: 'transform 0.2s'
                                }}
                              >
                                {expandedBudgetApp === app.id ? '▼' : '▶'}
                              </button>
                            </td>
                            <td style={{ fontWeight: '500' }}>{app.applicationId}</td>
                            <td>{app.applicantName}</td>
                            <td>{app.agencyName}</td>
                            <td style={{ textAlign: 'right', fontWeight: 'bold', color: '#059669' }}>
                              ${expandedBudgetApp === app.id && budgetEditData
                                ? calculateTotalAssistance({ ...app, monthlyBreakdown: budgetEditData.monthlyBreakdown }).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                                : app.assistanceAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td>
                              <div className="action-buttons">
                                <button
                                  className="btn-small btn-view"
                                  onClick={() => {
                                    setShowBudgetModal(false);
                                    viewApplication(app);
                                  }}
                                >
                                  View
                                </button>
                                <button
                                  className="btn-small"
                                  style={{ backgroundColor: '#f59e0b', color: 'white' }}
                                  onClick={() => openFurniturePopup(app)}
                                >
                                  Furniture
                                </button>
                              </div>
                            </td>
                          </tr>
                          {/* Expanded Edit Row */}
                          {expandedBudgetApp === app.id && budgetEditData && (
                            <tr>
                              <td colSpan="6" style={{ padding: '1rem', backgroundColor: '#f8fafc' }}>
                                <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1rem', backgroundColor: 'white' }}>
                                  <h4 style={{ margin: '0 0 1rem 0', color: '#1e40af' }}>
                                    Edit Monthly Breakdown - {app.applicantName}
                                  </h4>

                                  {budgetEditData.monthlyBreakdown && budgetEditData.monthlyBreakdown.length > 0 ? (
                                    <>
                                      <div style={{ maxHeight: '300px', overflowY: 'auto', marginBottom: '1rem' }}>
                                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                                          <thead>
                                            <tr style={{ backgroundColor: '#f1f5f9' }}>
                                              <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>Month</th>
                                              <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>Phase</th>
                                              <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>Rent</th>
                                              <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>Vista CAREs Pays</th>
                                              <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>Client Pays</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {budgetEditData.monthlyBreakdown.map((month, idx) => (
                                              <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '0.5rem' }}>{month.month}</td>
                                                <td style={{ padding: '0.5rem' }}>{month.phase}</td>
                                                <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                                                  <input
                                                    type="number"
                                                    step="0.01"
                                                    value={getRowRent(month, budgetEditData.monthlyRent)}
                                                    onChange={(e) => handleBudgetBreakdownChange(idx, 'rent', e.target.value)}
                                                    title={month.note || ''}
                                                    style={{
                                                      width: '100px',
                                                      padding: '0.35rem',
                                                      border: '1px solid #cbd5e1',
                                                      borderRadius: '4px',
                                                      textAlign: 'right'
                                                    }}
                                                  />
                                                </td>
                                                <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                                                  <input
                                                    type="number"
                                                    step="0.01"
                                                    value={month.assistance || 0}
                                                    onChange={(e) => handleBudgetBreakdownChange(idx, 'assistance', e.target.value)}
                                                    style={{
                                                      width: '100px',
                                                      padding: '0.35rem',
                                                      border: '1px solid #cbd5e1',
                                                      borderRadius: '4px',
                                                      textAlign: 'right'
                                                    }}
                                                  />
                                                </td>
                                                <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                                                  <input
                                                    type="number"
                                                    step="0.01"
                                                    value={month.clientPays || 0}
                                                    onChange={(e) => handleBudgetBreakdownChange(idx, 'clientPays', e.target.value)}
                                                    style={{
                                                      width: '100px',
                                                      padding: '0.35rem',
                                                      border: '1px solid #cbd5e1',
                                                      borderRadius: '4px',
                                                      textAlign: 'right'
                                                    }}
                                                  />
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                          <tfoot>
                                            <tr style={{ fontWeight: 'bold', backgroundColor: '#f1f5f9' }}>
                                              <td colSpan="3" style={{ padding: '0.75rem', textAlign: 'right' }}>Totals:</td>
                                              <td style={{ padding: '0.75rem', textAlign: 'right', color: '#059669' }}>
                                                ${calculateEditedTotal().toFixed(2)}
                                              </td>
                                              <td style={{ padding: '0.75rem', textAlign: 'right', color: '#dc2626' }}>
                                                ${budgetEditData.monthlyBreakdown.reduce((sum, m) => sum + (m.clientPays || 0), 0).toFixed(2)}
                                              </td>
                                            </tr>
                                          </tfoot>
                                        </table>
                                      </div>

                                      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                                        <button
                                          className="btn btn-secondary"
                                          onClick={() => {
                                            setExpandedBudgetApp(null);
                                            setBudgetEditData(null);
                                          }}
                                          style={{ padding: '0.5rem 1rem' }}
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          className="btn btn-success"
                                          onClick={saveBudgetChanges}
                                          style={{ padding: '0.5rem 1rem' }}
                                        >
                                          Save Changes
                                        </button>
                                      </div>
                                    </>
                                  ) : (
                                    <p style={{ color: '#6b7280' }}>No monthly breakdown data available for this application.</p>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ fontWeight: 'bold', backgroundColor: '#f3f4f6' }}>
                        <td></td>
                        <td colSpan="3" style={{ textAlign: 'right' }}>Total Committed:</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontSize: '1.1rem' }}>
                          ${budgetSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280', backgroundColor: '#f9fafb', borderRadius: '8px' }}>
                  <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📋</div>
                  <p style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>No approved applications yet</p>
                  <p style={{ fontSize: '0.9rem' }}>Approved applications will appear here with their committed amounts</p>
                </div>
              )}
            </div>

            <div className="modal-actions" style={{ marginTop: '1.5rem' }}>
              <button className="btn btn-secondary" onClick={() => setShowBudgetModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Furniture Money Modal - Approved Applicants */}
      {showFurnitureModal && (
        <div className="modal-overlay" onClick={() => setShowFurnitureModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '900px', maxHeight: '90vh' }}>
            <button className="modal-close" onClick={() => setShowFurnitureModal(false)}>×</button>

            <h2 style={{ marginBottom: '0.5rem' }}>Furniture Money - Approved Applicants</h2>
            <p style={{ fontSize: '0.9rem', color: '#666', marginBottom: '1.5rem' }}>
              Furniture money is drawn from the shared Vista CAREs budget shown on the main tracker above.
            </p>

            {/* Furniture Summary */}
            <div style={{
              background: 'linear-gradient(135deg, #b45309 0%, #f59e0b 100%)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem',
              color: 'white',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '0.85rem', opacity: 0.9 }}>Total Furniture Spent</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 'bold' }}>
                ${furnitureSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            {/* Approved Applicants with Furniture Amounts */}
            <div style={{ maxHeight: '50vh', overflowY: 'auto' }}>
              <h3 style={{ marginBottom: '1rem' }}>
                Clients ({getApprovedApplicationsWithFurnitureAmounts().length})
              </h3>

              {getApprovedApplicationsWithFurnitureAmounts().length > 0 ? (
                <table className="applications-table">
                  <thead style={{ position: 'sticky', top: 0, backgroundColor: '#fff', zIndex: 10 }}>
                    <tr>
                      <th>Application ID</th>
                      <th>Applicant Name</th>
                      <th>Agency</th>
                      <th style={{ textAlign: 'right' }}>Furniture Amount</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {getApprovedApplicationsWithFurnitureAmounts().map(app => (
                      <tr key={app.id}>
                        <td style={{ fontWeight: '500' }}>{app.applicationId}</td>
                        <td>{app.applicantName}</td>
                        <td>{app.agencyName}</td>
                        <td style={{ textAlign: 'right', fontWeight: 'bold', color: '#b45309' }}>
                          {editingFurnitureAppId === app.id ? (
                            <input
                              type="number"
                              step="0.01"
                              value={furnitureEditValue}
                              onChange={(e) => setFurnitureEditValue(e.target.value)}
                              style={{ width: '110px', padding: '0.35rem', textAlign: 'right' }}
                            />
                          ) : (
                            `$${app.furnitureAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          )}
                        </td>
                        <td>
                          <div className="action-buttons">
                            {editingFurnitureAppId === app.id ? (
                              <>
                                <button className="btn-small btn-approve" onClick={() => saveFurnitureAmount(app.id)}>
                                  Save
                                </button>
                                <button className="btn-small btn-secondary" onClick={cancelEditFurnitureAmount}>
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  className="btn-small"
                                  style={{ backgroundColor: '#3b82f6', color: 'white' }}
                                  onClick={() => startEditFurnitureAmount(app)}
                                >
                                  Edit
                                </button>
                                <button
                                  className="btn-small btn-view"
                                  onClick={() => {
                                    setShowFurnitureModal(false);
                                    viewApplication(app);
                                  }}
                                >
                                  View
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ fontWeight: 'bold', backgroundColor: '#f3f4f6' }}>
                      <td colSpan="3" style={{ textAlign: 'right' }}>Total:</td>
                      <td style={{ textAlign: 'right', color: '#b45309', fontSize: '1.1rem' }}>
                        ${furnitureSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              ) : (
                <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280', backgroundColor: '#f9fafb', borderRadius: '8px' }}>
                  <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🛋️</div>
                  <p style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>No furniture money spent yet</p>
                  <p style={{ fontSize: '0.9rem' }}>Add a Furniture Amount when editing an approved application to see it here</p>
                </div>
              )}
            </div>

            <div className="modal-actions" style={{ marginTop: '1.5rem' }}>
              <button className="btn btn-secondary" onClick={() => setShowFurnitureModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Furniture Amount Quick-Add Popup */}
      {furniturePopupApp && (
        <div className="modal-overlay" onClick={closeFurniturePopup}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <button className="modal-close" onClick={closeFurniturePopup}>×</button>

            <h2 style={{ marginBottom: '0.25rem' }}>Furniture Money</h2>
            <p style={{ fontSize: '0.9rem', color: '#666', marginBottom: '1.25rem' }}>
              {furniturePopupApp.applicantName} — {furniturePopupApp.applicationId}
            </p>

            <div style={{ marginBottom: '1.5rem' }}>
              <label><strong>Amount Spent on Furniture:</strong></label>
              <input
                type="number"
                step="0.01"
                autoFocus
                value={furniturePopupValue}
                onChange={(e) => setFurniturePopupValue(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', marginTop: '0.5rem', fontSize: '1.1rem' }}
              />
            </div>

            <div className="modal-actions">
              <button className="btn btn-success" onClick={saveFurniturePopupAmount}>
                Save
              </button>
              <button className="btn btn-secondary" onClick={closeFurniturePopup}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Referrals Modal */}
      {showReferralsModal && (
        <div className="modal-overlay" onClick={() => setShowReferralsModal(false)}>
          <div className="modal-content" style={{ maxWidth: '900px', maxHeight: '85vh' }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1rem', color: '#8b5cf6' }}>Referrals by Agency</h2>

            {/* Date Filter */}
            <div style={{
              display: 'flex',
              gap: '1rem',
              marginBottom: '1.5rem',
              padding: '1rem',
              backgroundColor: '#f8fafc',
              borderRadius: '8px',
              alignItems: 'flex-end',
              flexWrap: 'wrap'
            }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem', fontWeight: '500' }}>From Date</label>
                <input
                  type="date"
                  value={referralsDateFilter.dateFrom}
                  onChange={(e) => setReferralsDateFilter(prev => ({ ...prev, dateFrom: e.target.value }))}
                  style={{ padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem', fontWeight: '500' }}>To Date</label>
                <input
                  type="date"
                  value={referralsDateFilter.dateTo}
                  onChange={(e) => setReferralsDateFilter(prev => ({ ...prev, dateTo: e.target.value }))}
                  style={{ padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                />
              </div>
              <button
                className="btn btn-primary"
                onClick={handleReferralsDateFilter}
                style={{ backgroundColor: '#8b5cf6' }}
              >
                Filter
              </button>
              <button
                className="btn btn-secondary"
                onClick={clearReferralsDateFilter}
              >
                Clear
              </button>
            </div>

            {/* Referrals Table */}
            <div style={{ overflowY: 'auto', maxHeight: '55vh' }}>
              <table className="applications-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Agency</th>
                    <th>Case Manager</th>
                    <th>Program</th>
                    <th style={{ textAlign: 'center' }}>Total</th>
                    <th style={{ textAlign: 'center' }}>Approved</th>
                    <th style={{ textAlign: 'center' }}>Denied</th>
                    <th style={{ textAlign: 'center' }}>Pending</th>
                    <th style={{ textAlign: 'right' }}>Approved $</th>
                  </tr>
                </thead>
                <tbody>
                  {referralsData.length === 0 ? (
                    <tr>
                      <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                        No referrals found for the selected date range
                      </td>
                    </tr>
                  ) : (
                    referralsData.map((ref, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: '500' }}>{ref.agencyName}</td>
                        <td>{ref.caseManagerName}</td>
                        <td>{ref.referringProgram}</td>
                        <td style={{ textAlign: 'center', fontWeight: '600' }}>{ref.totalReferrals}</td>
                        <td style={{ textAlign: 'center', color: '#059669' }}>{ref.approved}</td>
                        <td style={{ textAlign: 'center', color: '#dc2626' }}>{ref.denied}</td>
                        <td style={{ textAlign: 'center', color: '#f59e0b' }}>{ref.pending}</td>
                        <td style={{ textAlign: 'right', fontWeight: '500', color: '#059669' }}>
                          ${ref.totalApprovedAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {referralsData.length > 0 && (
                  <tfoot>
                    <tr style={{ fontWeight: 'bold', backgroundColor: '#f1f5f9' }}>
                      <td colSpan="3" style={{ textAlign: 'right', padding: '0.75rem' }}>Totals:</td>
                      <td style={{ textAlign: 'center' }}>{referralsData.reduce((sum, r) => sum + r.totalReferrals, 0)}</td>
                      <td style={{ textAlign: 'center', color: '#059669' }}>{referralsData.reduce((sum, r) => sum + r.approved, 0)}</td>
                      <td style={{ textAlign: 'center', color: '#dc2626' }}>{referralsData.reduce((sum, r) => sum + r.denied, 0)}</td>
                      <td style={{ textAlign: 'center', color: '#f59e0b' }}>{referralsData.reduce((sum, r) => sum + r.pending, 0)}</td>
                      <td style={{ textAlign: 'right', color: '#059669' }}>
                        ${referralsData.reduce((sum, r) => sum + r.totalApprovedAmount, 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            <div className="modal-actions" style={{ marginTop: '1.5rem' }}>
              <button className="btn btn-secondary" onClick={() => setShowReferralsModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
