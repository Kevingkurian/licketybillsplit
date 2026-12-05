import decimal

# Function to round values to two decimal places
def round_value(value):
    return round(value, 2)

# Splits the costs of shared items among those who shared
def split_items(food_cost, food_count):
    for key, value in food_count.items():
        food_cost[key] /= value

# Finds the items according to their number rather than their name
def get_item_name_by_number(number, food_cost):
    for i, (key, value) in enumerate(food_cost.items(), start=1):
        if i == number:
            return key
    return None

def main():
    # Step 1: Asks for the number of people dining and their names
    person_count = int(input("How many people are dining?: "))
    sub_total_cost_per_person = {}

    persons = []
    for i in range(person_count):
        person_name = input(f"Person {i + 1}: ")
        persons.append(person_name)
        sub_total_cost_per_person[person_name] = None

    # Step 2: Asks for the itemized bill and costs
    num_items = int(input("\nHow many items are on the bill?: "))

    food_cost = {}
    food_count = {}
    sub_total = 0
    for i in range(num_items):
        item_name = input(f"Name of item {i + 1}: ")
        item_cost = float(input(f"Cost of {item_name}: $"))
        print("\n")
        food_cost[item_name] = item_cost
        food_count[item_name] = 0
        sub_total += item_cost

    # Step 3: Shows the itemized list
    print("List of items:")
    for i, (item_name, cost) in enumerate(food_cost.items(), start=1):
        print(f"{i}. {item_name} is ${round_value(cost)}")

    # Step 4: Asks for what each person ate
    items_by_person = {}
    print("\nWhat did each person eat? (enter the numbers separated by a space)")
    for person in persons:
        food_selected = input(f"{person}: ")
        food_selected_array = food_selected.split(" ")

        for item_number_string in food_selected_array:
            item_number_selected = int(item_number_string)
            item_name_selected = get_item_name_by_number(item_number_selected, food_cost)

            if person not in items_by_person:
                items_by_person[person] = []
            items_by_person[person].append(item_name_selected)
            food_count[item_name_selected] += 1

    split_items(food_cost, food_count)

    # Step 5: Calculates the subtotal cost per person
    for name, foods in items_by_person.items():
        person_sub_total = sum(food_cost[food] for food in foods)
        sub_total_cost_per_person[name] = person_sub_total

    # Step 6: Calculates the tip per person
    final_cost_per_person = {}
    print("\nHow much does each person want to tip?")
    for name in sub_total_cost_per_person:
        tip_percentage = float(input(f"{name}: %"))
        person_tip_total = sub_total_cost_per_person[name] * (1 + (tip_percentage / 100))
        final_cost_per_person[name] = person_tip_total

    # Step 7: Calculates the tax per person
    total_tax = float(input("\nHow much is the total tax?: $"))

    for name in items_by_person:
        person_tax_total = (sub_total_cost_per_person[name] / sub_total) * total_tax
        final_cost_per_person[name] += person_tax_total

    # Step 8: Displays the final amount owed by each person
    grand_total = 0
    for name, final_cost in final_cost_per_person.items():
        print(f"{name} owes ${round_value(final_cost)}. ")
        grand_total += final_cost

    print("\n")
    print(f"{'Subtotal:':<25}${round_value(sub_total)}")
    print(f"{'Total Tax:':<25}${round_value(total_tax)}")
    print(f"{'Total pre-Tip:':<25}${round_value(total_tax + sub_total)}")
    print(f"{'Tip:':<25}${round_value(grand_total - (total_tax + sub_total))}")
    print(f"{'Grand Total:':<25}${round_value(grand_total)}")

if __name__ == "__main__":
    main()
