// Application State
let flightLegs = [];
let legCounter = 0;

// Constants from application data
const FATIGUE_THRESHOLDS = {
  green_min: 90,
  yellow_min: 77,
  orange_min: 70,
  red_max: 69
};

const SLEEP_PARAMS = {
  baseline: 100,
  depletion_per_hour: 6.25,
  recovery_per_hour: 12.5,
  power_nap_benefit: 15,
  full_night_hours: 8,
  minimum_hours: 5
};

const CIRCADIAN = {
  wocl_start: 2,
  wocl_end: 6,
  lunch_dip_start: 14,
  lunch_dip_end: 16
};

// DOM Elements
const homeTimeZoneSelect = document.getElementById('homeTimeZone');
const flightLegsContainer = document.getElementById('flightLegsContainer');
const addLegBtn = document.getElementById('addLegBtn');
const analyzeBtn = document.getElementById('analyzeBtn');
const resetBtn = document.getElementById('resetBtn');
const resultsSection = document.getElementById('resultsSection');

// Initialize
function init() {
  addLegBtn.addEventListener('click', addFlightLeg);
  analyzeBtn.addEventListener('click', analyzeSchedule);
  resetBtn.addEventListener('click', resetForm);
  
  // Add first leg by default
  addFlightLeg();
}

// Add Flight Leg
function addFlightLeg() {
  legCounter++;
  const legId = `leg-${legCounter}`;
  
  const legHTML = `
    <div class="flight-leg" id="${legId}" data-leg-id="${legCounter}">
      <div class="flight-leg-header">
        <div class="leg-number">Flight Leg ${legCounter}</div>
        <button type="button" class="remove-leg-btn" onclick="removeLeg('${legId}')" title="Remove leg">✕</button>
      </div>
      <div class="flight-leg-grid">
        <div class="form-group">
          <label class="form-label">Departure Time</label>
          <input type="datetime-local" class="form-control" name="departureTime" required>
        </div>
        <div class="form-group">
          <label class="form-label">Arrival Time</label>
          <input type="datetime-local" class="form-control" name="arrivalTime" required>
        </div>
        <div class="form-group">
          <label class="form-label">Destination Time Zone</label>
          <select class="form-control" name="destinationTz" required>
            <option value="-5">Eastern (UTC-5)</option>
            <option value="-6">Central (UTC-6)</option>
            <option value="-7">Mountain (UTC-7)</option>
            <option value="-8">Pacific (UTC-8)</option>
            <option value="0">London (UTC+0)</option>
            <option value="9">Tokyo (UTC+9)</option>
            <option value="10">Sydney (UTC+10)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Layover Duration (hours)</label>
          <input type="number" class="form-control" name="layoverDuration" min="0" max="72" step="0.5" placeholder="0" required>
        </div>
      </div>
    </div>
  `;
  
  flightLegsContainer.insertAdjacentHTML('beforeend', legHTML);
}

// Remove Flight Leg
function removeLeg(legId) {
  const leg = document.getElementById(legId);
  if (leg) {
    leg.remove();
  }
  
  // Renumber remaining legs
  const remainingLegs = document.querySelectorAll('.flight-leg');
  remainingLegs.forEach((leg, index) => {
    const header = leg.querySelector('.leg-number');
    header.textContent = `Flight Leg ${index + 1}`;
  });
}

// Reset Form
function resetForm() {
  flightLegsContainer.innerHTML = '';
  legCounter = 0;
  flightLegs = [];
  resultsSection.style.display = 'none';
  addFlightLeg();
}

// Analyze Schedule
function analyzeSchedule() {
  // Collect data from form
  const homeTimezone = parseInt(homeTimeZoneSelect.value);
  const legs = [];
  
  const legElements = document.querySelectorAll('.flight-leg');
  
  if (legElements.length === 0) {
    alert('Please add at least one flight leg.');
    return;
  }
  
  let isValid = true;
  
  legElements.forEach((legEl, index) => {
    const departureTime = legEl.querySelector('[name="departureTime"]').value;
    const arrivalTime = legEl.querySelector('[name="arrivalTime"]').value;
    const destinationTz = parseInt(legEl.querySelector('[name="destinationTz"]').value);
    const layoverDuration = parseFloat(legEl.querySelector('[name="layoverDuration"]').value);
    
    if (!departureTime || !arrivalTime) {
      isValid = false;
      alert(`Please fill in all fields for Flight Leg ${index + 1}`);
      return;
    }
    
    legs.push({
      legNumber: index + 1,
      departureTime: new Date(departureTime),
      arrivalTime: new Date(arrivalTime),
      destinationTz,
      layoverDuration: layoverDuration || 0
    });
  });
  
  if (!isValid || legs.length === 0) {
    return;
  }
  
  // Perform Fatigue Analysis
  const analysis = performFatigueAnalysis(legs, homeTimezone);
  
  // Display Results
  displayResults(analysis, legs, homeTimezone);
  
  // Scroll to results
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Fatigue Analysis Engine
function performFatigueAnalysis(legs, homeTimezone) {
  let sleepTank = SLEEP_PARAMS.baseline;
  const legAnalysis = [];
  let totalDutyHours = 0;
  let totalSleepOpportunity = 0;
  
  legs.forEach((leg, index) => {
    // Calculate flight duration
    const flightDurationMs = leg.arrivalTime - leg.departureTime;
    const flightDurationHours = flightDurationMs / (1000 * 60 * 60);
    
    // Deplete sleep tank during flight
    sleepTank -= flightDurationHours * SLEEP_PARAMS.depletion_per_hour;
    
    // Calculate circadian factor at arrival
    const arrivalHour = leg.arrivalTime.getHours();
    const circadianFactor = calculateCircadianFactor(arrivalHour);
    
    // Calculate time zone impact
    const prevTz = index === 0 ? homeTimezone : legs[index - 1].destinationTz;
    const tzChange = leg.destinationTz - prevTz;
    const jetLagPenalty = Math.abs(tzChange) * 2; // 2% penalty per hour of time zone change
    
    // Calculate effectiveness at end of duty
    let effectiveness = sleepTank * circadianFactor - jetLagPenalty;
    effectiveness = Math.max(0, Math.min(100, effectiveness));
    
    totalDutyHours += flightDurationHours;
    
    legAnalysis.push({
      legNumber: leg.legNumber,
      flightDuration: flightDurationHours,
      arrivalTime: leg.arrivalTime,
      effectiveness,
      sleepTankBefore: sleepTank + (flightDurationHours * SLEEP_PARAMS.depletion_per_hour),
      sleepTankAfter: sleepTank,
      circadianFactor,
      tzChange,
      layoverDuration: leg.layoverDuration
    });
    
    // Restore during layover
    if (leg.layoverDuration > 0) {
      const optimalSleepHours = calculateOptimalSleep(leg.arrivalTime, leg.layoverDuration, leg.destinationTz);
      const sleepRecovery = optimalSleepHours * SLEEP_PARAMS.recovery_per_hour;
      sleepTank = Math.min(SLEEP_PARAMS.baseline, sleepTank + sleepRecovery);
      totalSleepOpportunity += optimalSleepHours;
      
      legAnalysis[index].optimalSleep = optimalSleepHours;
      legAnalysis[index].sleepTankAfterRest = sleepTank;
    }
  });
  
  // Calculate average effectiveness
  const avgEffectiveness = legAnalysis.reduce((sum, leg) => sum + leg.effectiveness, 0) / legAnalysis.length;
  
  return {
    legAnalysis,
    avgEffectiveness,
    totalDutyHours,
    totalSleepOpportunity,
    riskLevel: getRiskLevel(avgEffectiveness)
  };
}

// Calculate Circadian Factor (0-1 multiplier)
function calculateCircadianFactor(hour) {
  // WOCL (2-6 AM): lowest alertness
  if (hour >= CIRCADIAN.wocl_start && hour < CIRCADIAN.wocl_end) {
    return 0.7;
  }
  // Post-lunch dip (2-4 PM): moderate decrease
  if (hour >= CIRCADIAN.lunch_dip_start && hour < CIRCADIAN.lunch_dip_end) {
    return 0.85;
  }
  // Optimal hours (9 AM - 12 PM, 4 PM - 9 PM)
  if ((hour >= 9 && hour < 12) || (hour >= 16 && hour < 21)) {
    return 1.0;
  }
  // Other hours: slight decrease
  return 0.9;
}

// Calculate Optimal Sleep Duration
function calculateOptimalSleep(arrivalTime, layoverDuration, timezone) {
  if (layoverDuration < 4) {
    // Short layover: power nap only
    return Math.min(1, layoverDuration * 0.5);
  } else if (layoverDuration < 8) {
    // Medium layover: aim for 4-6 hours
    return Math.min(6, layoverDuration * 0.75);
  } else {
    // Long layover: full night sleep
    return Math.min(SLEEP_PARAMS.full_night_hours, layoverDuration * 0.6);
  }
}

// Get Risk Level
function getRiskLevel(effectiveness) {
  if (effectiveness >= FATIGUE_THRESHOLDS.green_min) return 'green';
  if (effectiveness >= FATIGUE_THRESHOLDS.yellow_min) return 'yellow';
  if (effectiveness >= FATIGUE_THRESHOLDS.orange_min) return 'orange';
  return 'red';
}

// Display Results
function displayResults(analysis, legs, homeTimezone) {
  // Show results section
  resultsSection.style.display = 'block';
  
  // Update metrics
  document.getElementById('avgEffectiveness').textContent = `${analysis.avgEffectiveness.toFixed(1)}%`;
  document.getElementById('avgEffectiveness').className = `metric-value risk-${analysis.riskLevel}`;
  
  const riskLevelText = {
    green: '✓ Good - Well Rested',
    yellow: '⚠ Monitor - Moderate Fatigue',
    orange: '⚠ Caution - High Fatigue',
    red: '✗ Critical - Safety Risk'
  };
  document.getElementById('riskLevel').textContent = riskLevelText[analysis.riskLevel];
  document.getElementById('riskLevel').className = `metric-value risk-${analysis.riskLevel}`;
  
  document.getElementById('totalDuty').textContent = `${analysis.totalDutyHours.toFixed(1)} hrs`;
  document.getElementById('totalSleep').textContent = `${analysis.totalSleepOpportunity.toFixed(1)} hrs`;
  
  // Update effectiveness bar
  const effectivenessBar = document.getElementById('effectivenessBar');
  effectivenessBar.style.width = `${analysis.avgEffectiveness}%`;
  effectivenessBar.className = `effectiveness-fill bar-${analysis.riskLevel}`;
  
  // Display timeline
  displayTimeline(analysis.legAnalysis, legs);
  
  // Display action plan
  displayActionPlan(analysis, legs, homeTimezone);
  
  // Display detailed recommendations
  displayRecommendations(analysis, legs, homeTimezone);
}

// Display Timeline
function displayTimeline(legAnalysis, legs) {
  const container = document.getElementById('timelineContainer');
  container.innerHTML = '';
  
  legAnalysis.forEach((leg, index) => {
    const riskLevel = getRiskLevel(leg.effectiveness);
    const badgeClass = `badge-${riskLevel}`;
    const borderColor = {
      green: '#22c55e',
      yellow: '#eab308',
      orange: 'var(--color-warning)',
      red: 'var(--color-error)'
    }[riskLevel];
    
    const tzChangeText = leg.tzChange !== 0 ? 
      `<p><strong>Time Zone:</strong> ${leg.tzChange > 0 ? 'Eastbound' : 'Westbound'} (${Math.abs(leg.tzChange)} hrs)</p>` : '';
    
    const sleepText = leg.optimalSleep ? 
      `<p><strong>Sleep Opportunity:</strong> ${leg.optimalSleep.toFixed(1)} hours recommended</p>` : '';
    
    const timelineHTML = `
      <div class="timeline-item">
        <div class="timeline-marker">
          <div class="timeline-dot" style="border-color: ${borderColor};"></div>
          ${index < legAnalysis.length - 1 ? '<div class="timeline-line"></div>' : ''}
        </div>
        <div class="timeline-content" style="border-left-color: ${borderColor};">
          <h4>Flight Leg ${leg.legNumber}</h4>
          <p><strong>Arrival:</strong> ${legs[index].arrivalTime.toLocaleString()}</p>
          <p><strong>Flight Duration:</strong> ${leg.flightDuration.toFixed(1)} hours</p>
          ${tzChangeText}
          <p><strong>Effectiveness at Arrival:</strong> ${leg.effectiveness.toFixed(1)}%</p>
          ${sleepText}
          ${leg.layoverDuration > 0 ? `<p><strong>Layover:</strong> ${leg.layoverDuration} hours</p>` : ''}
          <div class="effectiveness-badge ${badgeClass}">${leg.effectiveness.toFixed(0)}% Effectiveness</div>
        </div>
      </div>
    `;
    
    container.insertAdjacentHTML('beforeend', timelineHTML);
  });
}

// Display Action Plan
function displayActionPlan(analysis, legs, homeTimezone) {
  const container = document.getElementById('actionPlanContainer');
  container.innerHTML = '';
  
  const actions = [];
  
  // Priority 1: Address critical fatigue periods
  const criticalLegs = analysis.legAnalysis.filter(leg => leg.effectiveness < FATIGUE_THRESHOLDS.yellow_min);
  if (criticalLegs.length > 0) {
    const firstCritical = criticalLegs[0];
    actions.push({
      title: `Prioritize Sleep Before Leg ${firstCritical.legNumber}`,
      description: `Your effectiveness drops to ${firstCritical.effectiveness.toFixed(0)}% during this leg. Get a full 8 hours of quality sleep before departure if possible.`
    });
  } else {
    actions.push({
      title: 'Maintain Regular Sleep Schedule',
      description: 'Your pairing shows good effectiveness levels. Stick to consistent sleep times during layovers.'
    });
  }
  
  // Priority 2: Time zone strategy
  const hasEastbound = analysis.legAnalysis.some(leg => leg.tzChange > 2);
  const hasWestbound = analysis.legAnalysis.some(leg => leg.tzChange < -2);
  
  if (hasEastbound) {
    actions.push({
      title: 'Eastbound Flight Strategy',
      description: 'Seek bright light in the afternoon/evening. Avoid bright light in early morning. Consider 0.5-3mg melatonin 2 hours before desired bedtime at destination.'
    });
  } else if (hasWestbound) {
    actions.push({
      title: 'Westbound Flight Strategy',
      description: 'Seek bright light in late afternoon/early evening. This helps delay your circadian rhythm to match the new time zone. Stay awake until local bedtime.'
    });
  } else {
    actions.push({
      title: 'Caffeine Strategy During WOCL',
      description: 'Use 200-300mg caffeine strategically during your Window of Circadian Low (2-6 AM). Avoid caffeine within 8 hours of planned sleep.'
    });
  }
  
  // Priority 3: Layover optimization
  const longestLayover = Math.max(...analysis.legAnalysis.map(leg => leg.layoverDuration || 0));
  if (longestLayover >= 12) {
    actions.push({
      title: 'Optimize Your Long Layover',
      description: `You have a ${longestLayover}-hour layover. Arrive at hotel 2 hours before sleep window. Use the hotel checklist below to optimize your sleep environment.`
    });
  } else if (longestLayover > 4) {
    actions.push({
      title: 'Strategic Napping',
      description: 'For mid-length layovers, aim for 4-6 hours of sleep. Set multiple alarms. Avoid sleep inertia by allowing 15-20 minutes to wake fully before duty.'
    });
  } else {
    actions.push({
      title: 'Power Nap Strategy',
      description: 'With short layovers, take a 20-30 minute power nap if needed. Avoid longer naps which can cause sleep inertia and disrupt night sleep.'
    });
  }
  
  actions.forEach((action, index) => {
    const actionHTML = `
      <div class="action-item">
        <div class="action-number">${index + 1}</div>
        <div class="action-content">
          <h4>${action.title}</h4>
          <p>${action.description}</p>
        </div>
      </div>
    `;
    container.insertAdjacentHTML('beforeend', actionHTML);
  });
}

// Display Recommendations
function displayRecommendations(analysis, legs, homeTimezone) {
  const container = document.getElementById('recommendationsContainer');
  container.innerHTML = '';
  
  // Layover-specific recommendations
  const layoverSection = document.createElement('div');
  layoverSection.className = 'recommendation-section';
  layoverSection.innerHTML = '<h3>⏰ Layover Sleep Schedule</h3>';
  
  analysis.legAnalysis.forEach((leg, index) => {
    if (leg.layoverDuration > 0) {
      const arrivalTime = legs[index].arrivalTime;
      const sleepStartTime = calculateOptimalSleepStart(arrivalTime, leg.layoverDuration);
      const sleepEndTime = new Date(sleepStartTime.getTime() + (leg.optimalSleep * 60 * 60 * 1000));
      
      const recHTML = `
        <div class="recommendation-item">
          <strong>Leg ${leg.legNumber} Layover (${leg.layoverDuration} hours):</strong><br>
          Arrive hotel by: ${arrivalTime.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}<br>
          Sleep window: ${sleepStartTime.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})} - ${sleepEndTime.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}<br>
          Target sleep: ${leg.optimalSleep.toFixed(1)} hours
        </div>
      `;
      layoverSection.insertAdjacentHTML('beforeend', recHTML);
    }
  });
  container.appendChild(layoverSection);
  
  // Caffeine strategy
  const caffeineSection = document.createElement('div');
  caffeineSection.className = 'recommendation-section';
  caffeineSection.innerHTML = `
    <h3>☕ Caffeine Strategy</h3>
    <div class="recommendation-item">
      <strong>Optimal dose:</strong> 200-300mg (about 2 cups of coffee)<br>
      Takes effect in 30 minutes, lasts 3-4 hours
    </div>
    <div class="recommendation-item">
      <strong>Best timing:</strong> During your circadian lows (2-6 AM, 2-4 PM) when you need it most
    </div>
    <div class="recommendation-item">
      <strong>Avoid:</strong> Within 8 hours of planned sleep. Caffeine can stay in your system and disrupt sleep quality
    </div>
  `;
  container.appendChild(caffeineSection);
  
  // Light exposure
  const lightSection = document.createElement('div');
  lightSection.className = 'recommendation-section';
  
  const hasSignificantTzChange = analysis.legAnalysis.some(leg => Math.abs(leg.tzChange) > 3);
  if (hasSignificantTzChange) {
    lightSection.innerHTML = `
      <h3>☀️ Light Exposure Strategy</h3>
      <div class="recommendation-item">
        <strong>Light is your best tool for adjusting to new time zones.</strong> Your eyes detect light and signal your brain to adjust your circadian rhythm.
      </div>
      <div class="recommendation-item">
        <strong>For Eastbound travel:</strong> Seek bright light in the afternoon/evening at destination. Avoid morning light for first 2 days.
      </div>
      <div class="recommendation-item">
        <strong>For Westbound travel:</strong> Seek bright light in late afternoon/evening. This delays your body clock to match the new timezone.
      </div>
      <div class="recommendation-item">
        <strong>Practical tips:</strong> Go outside or sit by a window during optimal light times. Wear sunglasses during times to avoid light.
      </div>
    `;
  } else {
    lightSection.innerHTML = `
      <h3>☀️ Light Exposure</h3>
      <div class="recommendation-item">
        <strong>Morning light:</strong> Helps you wake up and sets your circadian rhythm. Aim for 30 minutes outdoors or by a window.
      </div>
      <div class="recommendation-item">
        <strong>Evening darkness:</strong> Dim lights 1-2 hours before bed. This signals your brain to produce melatonin for sleep.
      </div>
    `;
  }
  container.appendChild(lightSection);
  
  // Exercise
  const exerciseSection = document.createElement('div');
  exerciseSection.className = 'recommendation-section';
  exerciseSection.innerHTML = `
    <h3>🏃 Exercise Recommendations</h3>
    <div class="recommendation-item">
      <strong>Timing:</strong> Exercise 2-3 hours before bedtime promotes sleep, but avoid vigorous exercise within 2 hours of sleep as it can be too stimulating.
    </div>
    <div class="recommendation-item">
      <strong>Duration:</strong> Even 30 minutes of moderate exercise can improve sleep quality by 65%.
    </div>
    <div class="recommendation-item">
      <strong>Hotel options:</strong> Use hotel gym, do bodyweight exercises in room, or take a brisk walk outside.
    </div>
  `;
  container.appendChild(exerciseSection);
}

// Calculate Optimal Sleep Start Time
function calculateOptimalSleepStart(arrivalTime, layoverDuration) {
  // For short layovers, sleep ASAP
  if (layoverDuration <= 6) {
    return new Date(arrivalTime.getTime() + (2 * 60 * 60 * 1000)); // 2 hours after arrival
  }
  
  // For longer layovers, align with circadian rhythm
  const arrivalHour = arrivalTime.getHours();
  
  // If arriving in morning/afternoon, sleep in evening
  if (arrivalHour >= 6 && arrivalHour < 18) {
    const sleepTime = new Date(arrivalTime);
    sleepTime.setHours(22, 0, 0, 0); // 10 PM
    if (sleepTime <= arrivalTime) {
      sleepTime.setDate(sleepTime.getDate() + 1);
    }
    return sleepTime;
  }
  
  // If arriving evening/night, sleep soon
  return new Date(arrivalTime.getTime() + (1.5 * 60 * 60 * 1000)); // 1.5 hours after arrival
}

// Initialize app
init();