import test from 'node:test'
import assert from 'node:assert/strict'
import { isEmployeeSelfOnly, isOwnEmployeeRecord, scopeEmployeesForUser } from './permissions.js'

test('isEmployeeSelfOnly returns true for employee/candidate logins and false for management roles', () => {
  assert.equal(isEmployeeSelfOnly({ role: 'employee' }), true)
  assert.equal(isEmployeeSelfOnly({ role: 'candidate' }), true)
  assert.equal(isEmployeeSelfOnly({ role: 'agent' }), true)
  assert.equal(isEmployeeSelfOnly({ role: 'hr' }), false)
  assert.equal(isEmployeeSelfOnly({ role: 'manager' }), false)
  assert.equal(isEmployeeSelfOnly({ role: 'admin' }), false)
  assert.equal(isEmployeeSelfOnly({ role: 'superadmin' }), false)
})

test('scopeEmployeesForUser restricts employee logins strictly to their own record', () => {
  const employees = [
    { id: 'emp-1', emp_id: 'EMP381360', name: 'Azmal Khan', email: 'azmalnatty786@gmail.com', profile_id: 'user-azmal' },
    { id: 'emp-2', emp_id: 'EMP381361', name: 'Pranali Wandhare', email: 'pranali@gmail.com', profile_id: 'user-pranali' },
    { id: 'emp-3', emp_id: 'EMP381362', name: 'Arshiya Begum', email: 'arshiya@gmail.com', profile_id: 'user-arshiya' },
  ]

  const azmalUser = { id: 'user-azmal', email: 'AzmalNatty786@gmail.com', role: 'employee' }
  const scopedForAzmal = scopeEmployeesForUser(employees, azmalUser)
  assert.equal(scopedForAzmal.length, 1)
  assert.equal(scopedForAzmal[0].name, 'Azmal Khan')

  // Unknown employee gets empty list — never another candidate's progress
  const unknownUser = { id: 'user-other', email: 'someone@else.com', role: 'employee' }
  assert.equal(scopeEmployeesForUser(employees, unknownUser).length, 0)

  // HR / Admin still sees everyone
  const hrUser = { id: 'user-hr', email: 'hr@company.com', role: 'hr' }
  assert.equal(scopeEmployeesForUser(employees, hrUser).length, 3)
})

test('scopeEmployeesForUser deduplicates by preferring direct profile_id match', () => {
  const employees = [
    { id: 'emp-old', emp_id: 'EMP100', name: 'Azmal Khan', email: 'azmalnatty786@gmail.com', profile_id: null },
    { id: 'emp-linked', emp_id: 'EMP101', name: 'Azmal Khan', email: 'azmalnatty786@gmail.com', profile_id: 'user-azmal' },
  ]
  const azmalUser = { id: 'user-azmal', email: 'azmalnatty786@gmail.com', role: 'employee' }
  const scoped = scopeEmployeesForUser(employees, azmalUser)
  assert.equal(scoped.length, 1)
  assert.equal(scoped[0].id, 'emp-linked')
  assert.equal(isOwnEmployeeRecord(employees[1], azmalUser), true)
})
