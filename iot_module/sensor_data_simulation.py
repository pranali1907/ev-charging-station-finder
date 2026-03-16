import random
import time

while True:
    voltage = random.randint(210, 230)
    current = random.uniform(8, 15)

    power = voltage * current / 1000

    print("Voltage:", voltage)
    print("Current:", current)
    print("Power:", power, "kW")

    time.sleep(5)