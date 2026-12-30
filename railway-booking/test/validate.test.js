import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ValidationError, retentionDays, validateAdminTrip, validateBooking, validateEmail, validateManage, validatePhone, validateSearch,
} from '../lib/validate.js';

const ok = { tripId: 4, contactEmail: 'Asha@Example.com', passengers: [{ fullName: '  Asha   K ', age: 31, gender: 'F' }] };
const token = 'a'.repeat(43);

test('search accepts codes and a real date', () => {
  assert.deepEqual(validateSearch({ from: 'ndls', to: 'BCT', date: '2027-01-15' }), { from: 'NDLS', to: 'BCT', date: '2027-01-15' });
});

test('search rejects missing, equal or bad values', () => {
  assert.throws(() => validateSearch({}), ValidationError);
  assert.throws(() => validateSearch({ from: 'NDLS', to: 'NDLS', date: '2027-01-15' }), /different/);
  assert.throws(() => validateSearch({ from: 'NDLS', to: 'BCT', date: '2027-02-30' }), /real date/);
  assert.throws(() => validateSearch({ from: "NDLS'; drop", to: 'BCT', date: '2027-01-15' }), ValidationError);
  assert.throws(() => validateSearch({ from: ['NDLS'], to: 'BCT', date: '2027-01-15' }), ValidationError);
});

test('booking normalises a valid request', () => {
  const v = validateBooking(ok);
  assert.equal(v.contactEmail, 'asha@example.com');
  assert.equal(v.passengers[0].fullName, 'Asha K');
  assert.equal(v.contactPhone, null);
  assert.equal(v.seatNumbers, null);
});

test('booking rejects bad passengers and seat lists', () => {
  assert.throws(() => validateBooking({ ...ok, passengers: [] }), /at least one/);
  assert.throws(() => validateBooking({ ...ok, passengers: Array(7).fill(ok.passengers[0]) }), /at most 6/);
  assert.throws(() => validateBooking({ ...ok, passengers: [{ fullName: 'A', age: 121 }] }), /age/);
  assert.throws(() => validateBooking({ ...ok, passengers: [{ fullName: '<script>', age: 3 }] }), /not allowed/);
  assert.throws(() => validateBooking({ ...ok, passengers: [{ fullName: 'x'.repeat(81), age: 3 }] }), /1 to 80/);
  assert.throws(() => validateBooking({ ...ok, passengers: [{ fullName: 'A', age: 3, gender: 'Q' }] }), /gender/);
  assert.throws(() => validateBooking({ ...ok, seatNumbers: [1, 2] }), /one seat per passenger/);
  assert.throws(() => validateBooking({ ...ok, seatNumbers: [0] }), /seatNumbers/);
  assert.throws(() => validateBooking({ ...ok, tripId: '1 or 1=1' }), /tripId/);
  assert.throws(() => validateBooking('nope'), /JSON object/);
  assert.deepEqual(validateBooking({ ...ok, seatNumbers: [12] }).seatNumbers, [12]);
});

test('booking rejects repeated seats', () => {
  const two = { ...ok, passengers: [ok.passengers[0], ok.passengers[0]] };
  assert.throws(() => validateBooking({ ...two, seatNumbers: [3, 3] }), /repeat/);
});

test('email and phone checks', () => {
  assert.throws(() => validateEmail('not-an-email'), ValidationError);
  assert.throws(() => validateEmail(`${'a'.repeat(250)}@x.io`), ValidationError);
  assert.equal(validatePhone('+91 98765-43210'), '+919876543210');
  assert.equal(validatePhone(''), null);
  assert.throws(() => validatePhone('12ab'), ValidationError);
});

test('manage needs a 10-character PNR and a 43-character token', () => {
  assert.deepEqual(validateManage({ pnr: 'abcde23456', manageToken: token }), { pnr: 'ABCDE23456', manageToken: token });
  assert.throws(() => validateManage({ pnr: 'ABC', manageToken: token }), /pnr/);
  assert.throws(() => validateManage({ pnr: 'ABCDE23456', manageToken: 'short' }), /manageToken/);
});

test('admin trip needs time zones and a sane order', () => {
  const trip = {
    trainNumber: '12951', from: 'BCT', to: 'NDLS', departsAt: '2027-01-15T17:00:00+05:30', arrivesAt: '2027-01-16T08:50:00+05:30', class: '3A', totalSeats: 64, fareCents: 180000,
  };
  assert.equal(validateAdminTrip(trip).departsAt, '2027-01-15T11:30:00.000Z');
  assert.throws(() => validateAdminTrip({ ...trip, departsAt: '2027-01-15T17:00:00' }), /time zone/);
  assert.throws(() => validateAdminTrip({ ...trip, arrivesAt: trip.departsAt }), /after/);
  assert.throws(() => validateAdminTrip({ ...trip, class: 'XX' }), /class/);
  assert.throws(() => validateAdminTrip({ ...trip, totalSeats: 501 }), /totalSeats/);
  assert.equal(validateAdminTrip({ ...trip, fareCents: 0 }).fareCents, 0);
});

test('retention days default and bounds', () => {
  assert.equal(retentionDays(undefined), 365);
  assert.equal(retentionDays('7'), 30);
  assert.equal(retentionDays('400'), 400);
  assert.equal(retentionDays('999999'), 3650);
});
