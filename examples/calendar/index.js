import { services } from 'blood-native'
import 'blood-native/entry'

function calendar() {
  if (typeof require !== 'function') throw new Error('The browser preview has no calendar.')
  return require('./calendar.js').calendarModule({
    calendar: require('expo-calendar/legacy'),
    android: require('react-native').Platform.OS === 'android',
  })
}

services.add('calendar', {
  access: () => calendar().access(),
  day: (shift) => calendar().day(shift),
})
