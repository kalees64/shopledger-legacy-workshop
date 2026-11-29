var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function billedOrder(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 7,
    date: '2026-11-29',
    customer: 'Test customer',
    coupon: coupon || '',
    items: items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice applies the billed HSN slab and matches the order ledger', function () {
  // This is the shape stored by routes/orders.js: HSN is present, gstRate is not.
  var order = billedOrder([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 100, qty: 2 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);
  var reconciliation = reports.getGstReconciliation({ orders: [order] });

  assert.equal(order.tax, 10);
  assert.equal(order.total, 210);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, 10);
  assert.equal(figures.cgst, 5);
  assert.equal(figures.sgst, 5);
  assert.equal(figures.total, 210);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.rows[0].matched, true);
});

test('invoice matches the order ledger discount and GST for coupon orders', function () {
  var order = billedOrder([
    { id: 2, sku: 'TEA-1', name: 'Tea', hsn: '0902', price: 1000, qty: 1 }
  ], 'WELCOME');
  var figures = invoice.computeInvoiceFigures(order);
  var reconciliation = reports.getGstReconciliation({ orders: [order] });

  assert.equal(order.discount, 50);
  assert.equal(order.tax, 171);
  assert.equal(order.total, 1121);
  assert.equal(figures.discount, 50);
  assert.equal(figures.tax, 171);
  assert.equal(figures.cgst, 85.5);
  assert.equal(figures.sgst, 85.5);
  assert.equal(figures.total, 1121);
  assert.equal(reconciliation.rows[0].delta, 0);
  assert.equal(reconciliation.rows[0].matched, true);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.totalDelta, 0);
});

test('invoice matches the order ledger per-line GST rounding', function () {
  var order = billedOrder([
    { id: 3, name: 'Tiny item A', price: 0.01, qty: 1 },
    { id: 4, name: 'Tiny item B', price: 0.01, qty: 1 },
    { id: 5, name: 'Tiny item C', price: 0.01, qty: 1 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.tax, 0);
  assert.equal(order.total, 0.03);
  assert.deepEqual(figures.rows.map(function (row) { return row.lineTax; }), [0, 0, 0]);
  assert.equal(figures.tax, 0);
  assert.equal(figures.total, 0.03);
});

test('printable invoice labels the combined CGST and SGST amount', function () {
  var order = billedOrder([
    { id: 6, name: 'Rice', hsn: '1006', price: 100, qty: 1 }
  ]);
  var html = invoice.render(order);

  assert.match(html, /CGST \+ SGST \(Total GST\)/);
  assert.doesNotMatch(html, /<td>CGST<\/td>|<td>SGST<\/td>/);
});
