// src/components/common/SearchableSelect.tsx
import React, { useState, useEffect, useRef } from 'react';

interface Option {
    value: string;
    label: string;
}

interface SearchableSelectProps {
    options: Option[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({ options, value, onChange, placeholder = 'بحث أو اختيار...', disabled = false }) => {
    const [isOpen, setIsOpen] = useState(false);
    // This state now holds the text for both display and searching
    const [displayText, setDisplayText] = useState('');
    // This new state tracks if the user is actively searching
    const [isSearching, setIsSearching] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);

    // When the parent's value changes, update the display text
    useEffect(() => {
        const selectedOption = options.find(option => option.value === value);
        setDisplayText(selectedOption ? selectedOption.label : '');
    }, [value, options]);

    // Filter options based on user input, but show all if not searching
    const filteredOptions = (isSearching && displayText)
        ? options.filter(option =>
            option.label.toLowerCase().includes(displayText.toLowerCase())
        )
        : options;

    // When an item is selected from the list
    const handleSelect = (option: Option) => {
        onChange(option.value);
        setDisplayText(option.label);
        setIsSearching(false);
        setIsOpen(false);
    };

    // When the user types in the input
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setDisplayText(e.target.value);
        // If the user is typing, they are searching
        if (!isSearching) setIsSearching(true);
        // If the dropdown isn't open, open it
        if (!isOpen) setIsOpen(true);
    };
    
    // When the user clicks on the input
    const handleFocus = () => {
        if (disabled) return;
        // When focusing, reset the search to show all options
        setIsSearching(false);
        setIsOpen(true);
    };

    // Handle clicks outside the component to close the dropdown
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                // Revert to the selected value's label if the input is invalid
                const selectedOption = options.find(option => option.value === value);
                setDisplayText(selectedOption ? selectedOption.label : '');
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [value, options]);

    return (
        <div className="relative" ref={wrapperRef}>
            <input
                type="text"
                value={displayText}
                onChange={handleInputChange}
                onFocus={handleFocus}
                placeholder={placeholder}
                disabled={disabled}
                className={`w-full p-2 text-sm border bg-white rounded-lg focus:ring-delft-blue focus:border-delft-blue ${disabled ? 'bg-gray-100 cursor-not-allowed' : ''}`}
            />

            {isOpen && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg">
                    <ul className="max-h-60 overflow-y-auto">
                        {filteredOptions.length > 0 ? (
                            filteredOptions.map(option => (
                                <li
                                    key={option.value}
                                    onClick={() => handleSelect(option)}
                                    className="px-3 py-2 text-sm text-gray-700 hover:bg-delft-blue hover:text-white cursor-pointer"
                                >
                                    {option.label}
                                </li>
                            ))
                        ) : (
                            <li className="px-3 py-2 text-sm text-gray-500">لا توجد نتائج</li>
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default SearchableSelect;